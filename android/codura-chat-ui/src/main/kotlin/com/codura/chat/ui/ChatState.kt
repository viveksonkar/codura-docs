package com.codura.chat.ui

import com.codura.chat.ChannelConfig
import com.codura.chat.ChatEvent
import com.codura.chat.Citation
import com.codura.chat.CoduraChatClient
import com.codura.chat.CoduraChatException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class UiMessage(
    val key: String,
    val role: String, // "user" | "assistant"
    val text: String,
    val messageId: String? = null,
    val citations: List<Citation> = emptyList(),
    val streaming: Boolean = false,
    val feedback: Int? = null,
)

data class ChatUiState(
    val loading: Boolean = true,
    val config: ChannelConfig? = null,
    val messages: List<UiMessage> = emptyList(),
    val streaming: Boolean = false,
    val prechat: Boolean = false, // show the email form before the first message (ADR-0023)
    val error: String? = null,
    val lastQuestion: String? = null,
)

/**
 * UI state machine shared by the Compose screen and tests (channels.md §1): load config + history,
 * pre-chat email, send/stream, stop, retry, feedback, new conversation. Platform-independent.
 */
class ChatController(private val client: CoduraChatClient, private val scope: CoroutineScope) {
    private val _state = MutableStateFlow(ChatUiState())
    val state: StateFlow<ChatUiState> = _state.asStateFlow()
    private var job: Job? = null
    private var email: String? = null
    private var consent: Boolean? = null
    private var counter = 0

    fun load() = scope.launch {
        try {
            val config = client.config()
            val history = client.history().map {
                UiMessage("h${it.id}", it.role, it.content, if (it.role == "assistant") it.id else null, it.citations, feedback = it.feedback)
            }
            _state.update {
                it.copy(
                    loading = false,
                    config = config,
                    messages = history,
                    prechat = history.isEmpty() && config.visitorEmail.mode != "off",
                )
            }
        } catch (e: CoduraChatException) {
            _state.update { it.copy(loading = false, error = e.message) }
        }
    }

    /** Pre-chat form: [email] null means "skip" (allowed only for `optional`). */
    fun submitPrechat(email: String?, consent: Boolean): Boolean {
        val mode = _state.value.config?.visitorEmail?.mode ?: "off"
        if (email.isNullOrBlank() && mode == "required") return false
        if (!email.isNullOrBlank() && !consent) return false
        this.email = email?.trim()?.ifBlank { null }
        this.consent = if (this.email != null) consent else null
        _state.update { it.copy(prechat = false) }
        return true
    }

    fun send(question: String) {
        val q = question.trim()
        val limit = _state.value.config?.limits?.maxQuestionChars ?: 2000
        if (q.isEmpty() || q.length > limit || _state.value.streaming || _state.value.prechat) return
        val user = UiMessage("u${counter++}", "user", q)
        val answerKey = "a${counter++}"
        _state.update {
            it.copy(messages = it.messages + user + UiMessage(answerKey, "assistant", "", streaming = true), streaming = true, error = null, lastQuestion = q)
        }
        job = scope.launch {
            try {
                client.stream(q, email, consent).collect { event -> apply(answerKey, event) }
                email = null // only with the first message
                consent = null
            } catch (e: CoduraChatException) {
                _state.update { s -> s.copy(error = e.message, messages = s.messages.filterNot { it.key == answerKey && it.text.isEmpty() }) }
            } finally {
                _state.update { s -> s.copy(streaming = false, messages = s.messages.map { if (it.key == answerKey) it.copy(streaming = false) else it }) }
            }
        }
    }

    private fun apply(key: String, event: ChatEvent) {
        _state.update { s ->
            when (event) {
                is ChatEvent.Meta -> s.copy(messages = s.messages.map { if (it.key == key) it.copy(messageId = event.messageId) else it })
                is ChatEvent.Delta -> s.copy(messages = s.messages.map { if (it.key == key) it.copy(text = it.text + event.text) else it })
                is ChatEvent.Citations -> s.copy(messages = s.messages.map { if (it.key == key) it.copy(citations = event.items) else it })
                is ChatEvent.Done -> s
                is ChatEvent.Error -> s.copy(error = event.message)
            }
        }
    }

    /** Stop mid-stream: the partial answer stays, the server records `cancelled`. */
    fun stop() {
        job?.cancel()
    }

    fun retry() {
        val q = _state.value.lastQuestion ?: return
        _state.update { s -> s.copy(error = null, messages = s.messages.dropLastWhile { it.role == "assistant" }.dropLast(1)) }
        send(q)
    }

    fun feedback(key: String, value: Int) {
        val msg = _state.value.messages.firstOrNull { it.key == key } ?: return
        val id = msg.messageId ?: return
        _state.update { s -> s.copy(messages = s.messages.map { if (it.key == key) it.copy(feedback = value) else it }) }
        scope.launch {
            try {
                client.feedback(id, value)
            } catch (e: CoduraChatException) {
                _state.update { s -> s.copy(error = e.message, messages = s.messages.map { if (it.key == key) it.copy(feedback = msg.feedback) else it }) }
            }
        }
    }

    fun newConversation() = scope.launch {
        stop()
        client.reset()
        _state.update { it.copy(messages = emptyList(), error = null, prechat = it.config?.visitorEmail?.mode.let { m -> m != null && m != "off" }) }
    }
}
