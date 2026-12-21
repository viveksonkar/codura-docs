package com.codura.chat

import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import java.util.Locale

/** Replays docs/specs/fixtures/sse (shared with the TS client) through a mock server (M4-03). */
class CoduraChatClientTest {
    private lateinit var server: MockWebServer
    private val store = InMemoryChatStore()
    private val keyA = "pk_tenant_a_000000000000000000000000"
    private val keyB = "pk_tenant_b_000000000000000000000000"

    @Before fun setUp() { server = MockWebServer().also { it.start() } }
    @After fun tearDown() = server.shutdown()

    private fun fixture(name: String): String =
        requireNotNull(javaClass.classLoader?.getResource("sse/$name")) { "missing fixture $name" }.readText()

    private fun sse(name: String) = MockResponse().setHeader("Content-Type", "text/event-stream").setBody(fixture(name))

    private fun client(key: String = keyA) =
        CoduraChatClient(server.url("/").toString(), key, store, locale = { Locale.forLanguageTag("hi-IN") })

    @Test fun `parser replays the answer fixture and ignores pings and unknown events`() {
        val parser = SseParser()
        val events = fixture("answer.txt").lines().mapNotNull { parser.feed(it) } + listOfNotNull(parser.finish())
        assertEquals(5, events.size)
        assertEquals(ChatEvent.Meta("conv_fixture1", "msg_fixture_a1", "en"), events[0])
        assertEquals("The X200 warranty lasts **24 months** [1].", events.filterIsInstance<ChatEvent.Delta>().joinToString("") { it.text })
        val cites = events.filterIsInstance<ChatEvent.Citations>().single().items
        assertEquals("X200 Manual", cites.single().title)
        assertEquals(listOf("Warranty"), cites.single().headingPath)
        assertEquals(ChatEvent.Done("stop", 812), events.last())
    }

    @Test fun `stream sends headers, persists the conversation and reuses it`() = runBlocking {
        server.enqueue(sse("answer.txt"))
        server.enqueue(sse("answer_hi.txt"))
        val c = client()
        val events = c.stream("How long is the warranty?", visitorEmail = "a@b.co", consent = true).toList()
        assertTrue(events.last() is ChatEvent.Done)
        val first = server.takeRequest()
        assertEquals("/api/v1/chat/stream", first.path)
        assertEquals("Bearer $keyA", first.getHeader("Authorization"))
        assertEquals("hi-IN", first.getHeader("Accept-Language"))
        val visitor = first.getHeader("X-Codura-Visitor")!!
        val body1 = first.body.readUtf8()
        assertTrue(body1.contains("\"visitor_email\":\"a@b.co\"") && body1.contains("\"consent\":true"))
        assertFalse(body1.contains("conversation_id"))
        assertEquals("conv_fixture1", c.conversationId())

        c.stream("और बताइए", visitorEmail = "a@b.co", consent = true).toList()
        val second = server.takeRequest()
        val body2 = second.body.readUtf8()
        assertTrue(body2.contains("\"conversation_id\":\"conv_fixture1\""))
        assertFalse("email only with the first message", body2.contains("visitor_email"))
        assertEquals(visitor, second.getHeader("X-Codura-Visitor"))
    }

    @Test fun `another Tenant's key shares no identity or conversation`() = runBlocking {
        server.enqueue(sse("answer.txt"))
        server.enqueue(MockResponse().setBody("""{"assistant":{"id":"asst_b","name":"B Help"}}"""))
        client(keyA).stream("q").toList()
        val b = client(keyB)
        assertNull(b.conversationId())
        assertEquals("B Help", b.config().assistant.name)
        val reqA = server.takeRequest()
        val reqB = server.takeRequest()
        assertNotEquals(reqA.getHeader("X-Codura-Visitor"), reqB.getHeader("X-Codura-Visitor"))
    }

    @Test fun `error event ends the stream and fallback has no citations`() = runBlocking {
        server.enqueue(sse("error.txt"))
        server.enqueue(sse("fallback.txt"))
        val err = client().stream("q").toList()
        assertEquals("provider_unavailable", (err.last() as ChatEvent.Error).code)
        val fb = client().stream("unrelated").toList()
        assertEquals("fallback", (fb.last() as ChatEvent.Done).finishReason)
        assertTrue(fb.filterIsInstance<ChatEvent.Citations>().all { it.items.isEmpty() })
    }

    @Test fun `pre-stream errors surface the API error envelope`() = runBlocking {
        server.enqueue(
            MockResponse().setResponseCode(422)
                .setBody("""{"error":{"code":"visitor_email_required","message":"Please enter your email to start"}}"""),
        )
        try {
            client().stream("q").toList()
            fail("expected CoduraChatException")
        } catch (e: CoduraChatException) {
            assertEquals(422, e.status)
            assertEquals("visitor_email_required", e.code)
        }
    }

    @Test fun `cancelling the collector cancels the HTTP call`() = runBlocking {
        server.enqueue(
            MockResponse().setHeader("Content-Type", "text/event-stream")
                .setBody("event: meta\ndata: {\"conversation_id\":\"conv_x\",\"message_id\":\"m\",\"language\":\"en\"}\n\n")
                .setSocketPolicy(SocketPolicy.KEEP_OPEN),
        )
        val first = withTimeout(5_000) { client().stream("long question").first() }
        assertTrue(first is ChatEvent.Meta)
        assertEquals("conv_x", client().conversationId())
    }

    @Test fun `history restores messages and forgets a conversation that 404s`() = runBlocking {
        store.setConversationId(keyA, "conv_fixture1")
        server.enqueue(
            MockResponse().setBody(
                """{"items":[{"id":"m1","role":"user","content":"Hi","language":"en","citations":[],"feedback":null},""" +
                    """{"id":"m2","role":"assistant","content":"Hello","citations":[{"n":1,"title":"Manual"}],"feedback":1}]}""",
            ),
        )
        server.enqueue(MockResponse().setResponseCode(404).setBody("""{"error":{"code":"not_found","message":"x"}}"""))
        val items = client().history()
        assertEquals(listOf("user", "assistant"), items.map { it.role })
        assertEquals("Manual", items[1].citations.single().title)
        assertEquals("/api/v1/conversations/conv_fixture1/messages", server.takeRequest().path)
        assertEquals(emptyList<HistoryMessage>(), client().history())
        assertNull(client().conversationId())
    }

    @Test fun `feedback posts the value`() = runBlocking {
        server.enqueue(MockResponse().setResponseCode(204))
        client().feedback("msg_1", -1, "wrong page")
        val req = server.takeRequest()
        assertEquals("/api/v1/messages/msg_1/feedback", req.path)
        assertEquals("""{"value":-1,"note":"wrong page"}""", req.body.readUtf8())
    }

    @Test(expected = IllegalArgumentException::class)
    fun `secret keys are refused`() {
        CoduraChatClient("http://localhost", "sk_secret_value", store)
    }
}
