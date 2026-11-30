package com.codura.chat

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Events of `POST /api/v1/chat/stream` (specs/api.md §3.3). Unknown event types are ignored. */
sealed interface ChatEvent {
    data class Meta(val conversationId: String, val messageId: String, val language: String) : ChatEvent
    data class Delta(val text: String) : ChatEvent
    data class Citations(val items: List<Citation>) : ChatEvent
    data class Done(val finishReason: String, val latencyMs: Long) : ChatEvent
    data class Error(val code: String, val message: String) : ChatEvent
}

@Serializable
data class Citation(
    val n: Int,
    @SerialName("document_id") val documentId: String? = null,
    val title: String? = null,
    val page: Int? = null,
    @SerialName("heading_path") val headingPath: List<String> = emptyList(),
    val snippet: String? = null,
)

@Serializable
data class ChannelConfig(
    val assistant: AssistantInfo,
    val theme: Theme = Theme(),
    @SerialName("ui_languages") val uiLanguages: List<String> = emptyList(),
    val features: Features = Features(),
    @SerialName("visitor_email") val visitorEmail: VisitorEmail = VisitorEmail(),
    val branding: Boolean = true,
    val limits: Limits = Limits(),
)

@Serializable
data class AssistantInfo(
    val id: String,
    val name: String,
    @SerialName("default_language") val defaultLanguage: String = "en",
    @SerialName("welcome_text") val welcomeText: String = "",
)

@Serializable
data class Theme(
    val title: String? = null,
    val accent: String? = null,
    val position: String? = null,
    @SerialName("logo_url") val logoUrl: String? = null,
)

@Serializable
data class Features(val feedback: Boolean = true, val citations: Boolean = true)

@Serializable
data class VisitorEmail(
    val mode: String = "off",
    @SerialName("consent_text") val consentText: String = "",
    @SerialName("privacy_url") val privacyUrl: String? = null,
)

@Serializable
data class Limits(@SerialName("max_question_chars") val maxQuestionChars: Int = 2000)

@Serializable
data class HistoryMessage(
    val id: String,
    val role: String,
    val content: String,
    val language: String? = null,
    val citations: List<Citation> = emptyList(),
    val feedback: Int? = null,
    @SerialName("finish_reason") val finishReason: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
)

/** A JSON error envelope (specs/api.md §1.3) or a transport failure. */
class CoduraChatException(val status: Int, val code: String, message: String) : Exception(message)
