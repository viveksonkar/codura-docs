package com.codura.chat

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.job
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerialName
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * Public Chat API v1 client (specs/api.md §3, ADR-0011, ADR-0012). Uses only a publishable
 * Channel Key (`pk_…`, an `android` key): Channels hold no secrets.
 *
 * - [stream] returns a cold Flow; cancelling its collector cancels the HTTP call, which the server
 *   records as `finish_reason: cancelled`.
 * - The Conversation id from `meta` is persisted per Channel Key, so restarts resume it.
 */
class CoduraChatClient(
    apiUrl: String,
    val channelKey: String,
    private val store: ChatStore,
    private val http: OkHttpClient = defaultHttp(),
    private val locale: () -> Locale = { Locale.getDefault() },
) {
    private val base: HttpUrl = apiUrl.trimEnd('/').toHttpUrl()

    init {
        require(channelKey.startsWith("pk_")) { "Use a publishable Channel Key (pk_…), never a secret key" }
    }

    private suspend fun request(path: String): Request.Builder {
        val url = base.newBuilder().addPathSegments(path.trimStart('/')).build()
        return Request.Builder().url(url)
            .header("Authorization", "Bearer $channelKey")
            .header("X-Codura-Visitor", store.visitorId(channelKey))
            .header("Accept-Language", locale().toLanguageTag())
    }

    suspend fun config(): ChannelConfig = withContext(Dispatchers.IO) {
        execute(request("api/v1/channel/config").get().build()) { json.decodeFromString(ChannelConfig.serializer(), it) }
    }

    suspend fun conversationId(): String? = store.conversationId(channelKey)

    /** Start a new Conversation (the next question opens a fresh one). */
    suspend fun reset() = store.setConversationId(channelKey, null)

    /** Messages of the stored Conversation; a 404 forgets it (another Visitor/Tenant or deleted). */
    suspend fun history(): List<HistoryMessage> {
        val conversation = store.conversationId(channelKey) ?: return emptyList()
        return withContext(Dispatchers.IO) {
            try {
                execute(request("api/v1/conversations/$conversation/messages").get().build()) { body ->
                    json.parseToJsonElement(body).jsonObject["items"]?.jsonArray
                        ?.map { json.decodeFromJsonElement<HistoryMessage>(it) } ?: emptyList()
                }
            } catch (e: CoduraChatException) {
                if (e.status == 404) store.setConversationId(channelKey, null).let { emptyList() } else throw e
            }
        }
    }

    suspend fun feedback(messageId: String, value: Int, note: String? = null) {
        require(value == 1 || value == -1) { "value must be 1 or -1" }
        val body = json.encodeToString(FeedbackBody.serializer(), FeedbackBody(value, note))
        withContext(Dispatchers.IO) {
            execute(request("api/v1/messages/$messageId/feedback").post(body.toRequestBody(JSON)).build()) { }
        }
    }

    /**
     * Ask a question in the stored Conversation (or a new one). [visitorEmail] and [consent] are
     * sent only with the first message (ADR-0023). Pre-stream failures (auth, validation, rate
     * limits) throw [CoduraChatException].
     */
    fun stream(question: String, visitorEmail: String? = null, consent: Boolean? = null): Flow<ChatEvent> = flow {
        val conversation = store.conversationId(channelKey)
        val payload = StreamBody(
            question = question,
            conversationId = conversation,
            visitorEmail = if (conversation == null) visitorEmail else null,
            consent = if (conversation == null && visitorEmail != null) consent else null,
        )
        val req = request("api/v1/chat/stream")
            .header("Accept", "text/event-stream")
            .post(json.encodeToString(StreamBody.serializer(), payload).toRequestBody(JSON))
            .build()
        val call = http.newCall(req)
        val job = currentCoroutineContext().job
        val onCancel = job.invokeOnCompletion { call.cancel() } // stop upstream generation
        try {
            call.execute().use { res ->
                if (!res.isSuccessful) throw errorOf(res.code, res.body?.string().orEmpty())
                val source = res.body?.source() ?: return@use
                val parser = SseParser()
                while (true) {
                    val line = source.readUtf8Line() ?: break
                    val event = parser.feed(line) ?: continue
                    if (event is ChatEvent.Meta) store.setConversationId(channelKey, event.conversationId)
                    emit(event)
                    if (event is ChatEvent.Done || event is ChatEvent.Error) return@use
                }
                parser.finish()?.let { emit(it) }
            }
        } catch (e: IOException) {
            if (!job.isActive || call.isCanceled()) throw CancellationException("stream cancelled", e)
            throw CoduraChatException(0, "network", e.message ?: "Network error")
        } finally {
            onCancel.dispose()
        }
    }.flowOn(Dispatchers.IO)

    private fun <T> execute(req: Request, parse: (String) -> T): T {
        http.newCall(req).execute().use { res ->
            val body = res.body?.string().orEmpty()
            if (!res.isSuccessful) throw errorOf(res.code, body)
            return parse(body)
        }
    }

    @Serializable
    private data class StreamBody(
        val question: String,
        @SerialName("conversation_id") val conversationId: String? = null,
        @SerialName("visitor_email") val visitorEmail: String? = null,
        val consent: Boolean? = null,
    )

    @Serializable
    private data class FeedbackBody(val value: Int, val note: String? = null)

    companion object {
        private val JSON = "application/json".toMediaType()

        fun defaultHttp(): OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(120, TimeUnit.SECONDS) // SSE: the server pings every 15 s
            .build()

        internal fun errorOf(status: Int, body: String): CoduraChatException {
            val err = runCatching { json.parseToJsonElement(body).jsonObject["error"]?.jsonObject }.getOrNull()
            val code = err?.get("code")?.jsonPrimitive?.content ?: "http_$status"
            val message = err?.get("message")?.jsonPrimitive?.content ?: "Request failed ($status)"
            return CoduraChatException(status, code, message)
        }
    }
}
