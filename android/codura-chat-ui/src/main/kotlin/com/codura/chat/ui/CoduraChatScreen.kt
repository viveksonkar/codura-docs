package com.codura.chat.ui

import android.graphics.Color as AndroidColor
import android.text.method.LinkMovementMethod
import android.widget.TextView
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.text
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.codura.chat.Citation
import io.noties.markwon.Markwon

private fun parseAccent(hex: String?): Color? =
    hex?.takeIf { Regex("^#[0-9a-fA-F]{6}$").matches(it) }?.let { Color(AndroidColor.parseColor(it)) }

/**
 * Full-screen chat (FR-43, FR-47). Markdown is rendered with Markwon core only: raw HTML is never
 * interpreted (SEC-07). Layout mirrors automatically for RTL locales.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CoduraChatScreen(controller: ChatController, title: String? = null, onClose: (() -> Unit)? = null) {
    val state by controller.state.collectAsStateWithLifecycle()
    LaunchedEffect(controller) { controller.load() }
    val accent = parseAccent(state.config?.theme?.accent) ?: Color(0xFF2563EB)
    val scheme = if (isSystemInDarkTheme()) darkColorScheme(primary = accent) else lightColorScheme(primary = accent)
    MaterialTheme(colorScheme = scheme) {
        Scaffold(
            topBar = {
                TopAppBar(
                    title = { Text(title ?: state.config?.theme?.title ?: state.config?.assistant?.name.orEmpty()) },
                    navigationIcon = { if (onClose != null) TextButton(onClick = onClose) { Text("✕") } },
                    actions = { TextButton(onClick = { controller.newConversation() }) { Text(stringResource(R.string.codura_new_chat)) } },
                )
            },
        ) { padding ->
            Column(Modifier.padding(padding).fillMaxSize().imePadding()) {
                when {
                    state.loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                    state.prechat -> PreChat(controller, state.config?.visitorEmail?.mode == "required",
                        state.config?.visitorEmail?.consentText.orEmpty())
                    else -> Conversation(controller, state, Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun Conversation(controller: ChatController, state: ChatUiState, modifier: Modifier) {
    val list = rememberLazyListState()
    val count = state.messages.size + 1
    LaunchedEffect(count, state.messages.lastOrNull()?.text?.length) { list.animateScrollToItem(count - 1) }
    var draft by rememberSaveable { mutableStateOf("") }
    LazyColumn(modifier.fillMaxWidth().padding(horizontal = 12.dp), state = list, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            Bubble(isUser = false) { Text(state.config?.assistant?.welcomeText.orEmpty()) }
        }
        items(state.messages, key = { it.key }) { m ->
            if (m.role == "user") {
                Bubble(isUser = true) { Text(m.text, color = MaterialTheme.colorScheme.onPrimary) }
            } else {
                Bubble(isUser = false) {
                    Column(Modifier.semantics { if (m.streaming) liveRegion = LiveRegionMode.Polite }) {
                        MarkdownText(if (m.streaming) m.text + "▍" else m.text)
                        if (m.citations.isNotEmpty()) Citations(m.citations)
                        if (!m.streaming && m.messageId != null && state.config?.features?.feedback != false) {
                            Feedback(m.feedback) { v -> controller.feedback(m.key, v) }
                        }
                    }
                }
            }
        }
    }
    if (state.error != null) {
        Row(Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(state.error, color = MaterialTheme.colorScheme.error, modifier = Modifier.weight(1f))
            TextButton(onClick = { controller.retry() }) { Text(stringResource(R.string.codura_retry)) }
        }
    }
    Row(Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
        OutlinedTextField(
            value = draft,
            onValueChange = { draft = it.take(state.config?.limits?.maxQuestionChars ?: 2000) },
            modifier = Modifier.weight(1f),
            placeholder = { Text(stringResource(R.string.codura_placeholder)) },
            maxLines = 4,
        )
        if (state.streaming) {
            Button(onClick = { controller.stop() }, modifier = Modifier.padding(start = 8.dp)) { Text(stringResource(R.string.codura_stop)) }
        } else {
            Button(
                onClick = { controller.send(draft); draft = "" },
                enabled = draft.isNotBlank(),
                modifier = Modifier.padding(start = 8.dp),
            ) { Text(stringResource(R.string.codura_send)) }
        }
    }
    if (state.config?.branding != false) {
        Text(stringResource(R.string.codura_powered_by), style = MaterialTheme.typography.labelSmall,
            modifier = Modifier.fillMaxWidth().padding(bottom = 6.dp), textAlign = TextAlign.Center)
    }
}

@Composable
private fun Bubble(isUser: Boolean, content: @Composable () -> Unit) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start) {
        Surface(
            color = if (isUser) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant,
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier.widthIn(max = 320.dp),
        ) { Box(Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) { content() } }
    }
}

@Composable
private fun MarkdownText(markdown: String) {
    val context = LocalContext.current
    val markwon = remember(context) { Markwon.create(context) } // core only: no HTML plugin (SEC-07)
    val color = MaterialTheme.colorScheme.onSurfaceVariant.toArgb()
    AndroidView(
        // Expose the Markdown source to Compose semantics (UI tests); the TextView stays the reader.
        modifier = Modifier.testTag("codura-answer").semantics { text = AnnotatedString(markdown) },
        factory = { TextView(it).apply { movementMethod = LinkMovementMethod.getInstance(); textDirection = TextView.TEXT_DIRECTION_FIRST_STRONG } },
        update = { tv -> tv.setTextColor(color); markwon.setMarkdown(tv, markdown) },
    )
}

@Composable
private fun Citations(items: List<Citation>) {
    var open by remember { mutableStateOf<Citation?>(null) }
    Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        items.forEach { c ->
            Text(
                "[${c.n}]",
                modifier = Modifier
                    .background(MaterialTheme.colorScheme.surface, RoundedCornerShape(10.dp))
                    .clickable { open = c }
                    .padding(horizontal = 8.dp, vertical = 2.dp)
                    .semantics { contentDescription = c.title ?: "Source ${c.n}" },
                style = MaterialTheme.typography.labelSmall,
            )
        }
    }
    open?.let { c ->
        AlertDialog(
            onDismissRequest = { open = null },
            confirmButton = { TextButton(onClick = { open = null }) { Text("OK") } },
            title = { Text(listOfNotNull(c.title, c.page?.let { "p. $it" }).joinToString(" · ")) },
            text = { Text(c.snippet.orEmpty()) },
        )
    }
}

@Composable
private fun Feedback(current: Int?, onVote: (Int) -> Unit) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
        val up = stringResource(R.string.codura_helpful)
        val down = stringResource(R.string.codura_not_helpful)
        TextButton(onClick = { onVote(1) }, modifier = Modifier.semantics { contentDescription = up }) {
            Text(if (current == 1) "👍✓" else "👍")
        }
        TextButton(onClick = { onVote(-1) }, modifier = Modifier.semantics { contentDescription = down }) {
            Text(if (current == -1) "👎✓" else "👎")
        }
    }
}

@Composable
private fun PreChat(controller: ChatController, required: Boolean, consentText: String) {
    var email by rememberSaveable { mutableStateOf("") }
    var consent by rememberSaveable { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(stringResource(R.string.codura_prechat_intro))
        OutlinedTextField(value = email, onValueChange = { email = it.take(254) }, label = { Text(stringResource(R.string.codura_email)) }, singleLine = true, modifier = Modifier.fillMaxWidth())
        Row(verticalAlignment = Alignment.CenterVertically) {
            Checkbox(checked = consent, onCheckedChange = { consent = it })
            Text(consentText.ifBlank { stringResource(R.string.codura_consent) })
        }
        Button(onClick = { controller.submitPrechat(email, consent) }, enabled = email.isNotBlank() && consent, modifier = Modifier.fillMaxWidth()) {
            Text(stringResource(R.string.codura_start))
        }
        if (!required) {
            TextButton(onClick = { controller.submitPrechat(null, false) }, colors = ButtonDefaults.textButtonColors()) {
                Text(stringResource(R.string.codura_skip))
            }
        }
    }
}
