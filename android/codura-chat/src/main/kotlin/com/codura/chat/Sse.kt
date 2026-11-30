package com.codura.chat

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull

internal val json = Json { ignoreUnknownKeys = true; explicitNulls = false }

/**
 * Incremental SSE parser (text/event-stream): feed lines, get [ChatEvent]s. Comments (`: ping`),
 * unknown event types and malformed data are skipped (clients ignore unknown events, §3.3).
 */
class SseParser {
    private var event = ""
    private val data = StringBuilder()

    /** Returns an event when [line] completes one (a blank line), else null. */
    fun feed(line: String): ChatEvent? {
        when {
            line.isEmpty() -> return flush()
            line.startsWith(":") -> Unit
            line.startsWith("event:") -> event = line.substring(6).trim()
            line.startsWith("data:") -> {
                if (data.isNotEmpty()) data.append('\n')
                data.append(line.substring(5).removePrefix(" "))
            }
        }
        return null
    }

    /** Call at end of stream to emit a final event without a trailing blank line. */
    fun finish(): ChatEvent? = flush()

    private fun flush(): ChatEvent? {
        val name = event
        val payload = data.toString()
        event = ""
        data.setLength(0)
        if (name.isEmpty() || payload.isEmpty()) return null
        return runCatching { decode(name, json.parseToJsonElement(payload).jsonObject) }.getOrNull()
    }

    private fun decode(name: String, o: JsonObject): ChatEvent? = when (name) {
        "meta" -> ChatEvent.Meta(o.str("conversation_id"), o.str("message_id"), o.str("language").ifEmpty { "en" })
        "delta" -> ChatEvent.Delta(o.str("text"))
        "citations" -> ChatEvent.Citations(
            o["items"]?.jsonArray?.map { json.decodeFromJsonElement<Citation>(it) } ?: emptyList(),
        )
        "done" -> ChatEvent.Done(o.str("finish_reason").ifEmpty { "stop" }, o["latency_ms"]?.jsonPrimitive?.longOrNull ?: 0)
        "error" -> ChatEvent.Error(o.str("code").ifEmpty { "error" }, o.str("message"))
        else -> null
    }

    private fun JsonObject.str(key: String): String = this[key]?.jsonPrimitive?.contentOrNull ?: ""
}
