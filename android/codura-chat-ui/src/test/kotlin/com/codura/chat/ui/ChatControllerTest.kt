package com.codura.chat.ui

import com.codura.chat.CoduraChatClient
import com.codura.chat.InMemoryChatStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** The UI state machine against a mock server: pre-chat, streaming, citations, feedback (M4-05). */
class ChatControllerTest {
    private lateinit var server: MockWebServer

    @Before fun setUp() { server = MockWebServer().also { it.start() } }

    /** Never block the runBlocking thread: launched coroutines run on it. */
    private suspend fun take() = withContext(Dispatchers.IO) { requireNotNull(server.takeRequest(5, TimeUnit.SECONDS)) { "no request" } }
    @After fun tearDown() = server.shutdown()

    private val config = """{"assistant":{"id":"asst_1","name":"Help","welcome_text":"Hi!"},
        "visitor_email":{"mode":"required","consent_text":"OK to contact me"},"branding":false}"""
    private val answer = "event: meta\ndata: {\"conversation_id\":\"conv_1\",\"message_id\":\"msg_1\",\"language\":\"en\"}\n\n" +
        "event: delta\ndata: {\"text\":\"24 months [1]\"}\n\n" +
        "event: citations\ndata: {\"items\":[{\"n\":1,\"title\":\"Manual\",\"page\":3}]}\n\n" +
        "event: done\ndata: {\"finish_reason\":\"stop\",\"latency_ms\":5}\n\n"

    @Test fun `required email gates the chat, then a cited answer streams and feedback is sent`() = runBlocking {
        server.enqueue(MockResponse().setBody(config))
        server.enqueue(MockResponse().setHeader("Content-Type", "text/event-stream").setBody(answer))
        server.enqueue(MockResponse().setResponseCode(204))
        val client = CoduraChatClient(server.url("/").toString(), "pk_test_key_0000000000000", InMemoryChatStore())
        val c = ChatController(client, this)
        c.load().join()
        assertTrue(c.state.value.prechat)
        assertFalse(c.state.value.config!!.branding)

        assertFalse("required email can't be skipped", c.submitPrechat(null, false))
        assertFalse("consent is required", c.submitPrechat("a@b.co", false))
        assertTrue(c.submitPrechat("a@b.co", true))

        c.send("How long is the warranty?")
        val done = withTimeout(5_000) { c.state.first { !it.streaming && it.messages.size == 2 && it.messages[1].text.isNotEmpty() } }
        val reply = done.messages[1]
        assertEquals("24 months [1]", reply.text)
        assertEquals("Manual", reply.citations.single().title)
        assertEquals("msg_1", reply.messageId)
        take() // config
        assertTrue(take().body.readUtf8().contains("\"visitor_email\":\"a@b.co\""))

        c.feedback(reply.key, 1)
        withTimeout(5_000) { c.state.first { it.messages[1].feedback == 1 } }
        assertEquals("/api/v1/messages/msg_1/feedback", take().path)
    }
}
