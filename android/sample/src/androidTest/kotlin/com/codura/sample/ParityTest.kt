package com.codura.sample

import android.content.Intent
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.codura.chat.ui.CoduraChatActivity
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Channel parity checklist (channels.md §6, M4-07) on the emulator against the local compose stack
 * (http://10.0.2.2:8080) with the demo Tenant's dev-only Android key and real models.
 * Cross-Tenant isolation of the stored Conversation is covered by CoduraChatClientTest.
 */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class ParityTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val answerWait = 180_000L // real local models on a 6 GB GPU

    private fun launch(): ActivityScenario<CoduraChatActivity> {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val intent = Intent(context, CoduraChatActivity::class.java)
            .putExtra(CoduraChatActivity.EXTRA_API, BuildConfig.DEFAULT_API)
            .putExtra(CoduraChatActivity.EXTRA_KEY, BuildConfig.DEFAULT_KEY)
        return ActivityScenario.launch(intent)
    }

    /** An answer bubble (tagged) whose Markdown matches [pattern]. Off-screen items aren't composed. */
    private fun answerMatching(pattern: Regex) = SemanticsMatcher("answer ~ $pattern") { node ->
        node.config.getOrNull(SemanticsProperties.TestTag) == "codura-answer" &&
            node.config.getOrNull(SemanticsProperties.Text)?.any { pattern.containsMatchIn(it.text) } == true
    }

    private fun exists(matcher: SemanticsMatcher) = compose.onAllNodes(matcher).fetchSemanticsNodes().isNotEmpty()

    /** Send a question and wait until a finished answer matching [expect] is on screen. */
    private fun ask(question: String, expect: Regex) {
        compose.onNode(hasSetTextAction()).performTextInput(question)
        compose.onNodeWithText("Send").performClick()
        compose.waitUntil(answerWait) { exists(answerMatching(expect)) && exists(hasText("Send")) }
    }

    @Test
    fun fullChecklist() {
        val scenario = launch()
        // New conversation for a clean run, then skip the optional pre-chat email (ADR-0023).
        compose.waitUntil(30_000) { exists(hasText("New chat")) }
        compose.onNodeWithText("New chat").performClick()
        compose.waitUntil(30_000) { exists(hasText("Skip")) }
        compose.onNodeWithText("Skip").performClick()

        // 1. Welcome text in the device locale (English on the default emulator).
        compose.waitUntil(30_000) { exists(hasText("Hi! Ask me anything", substring = true)) }

        // 2. Cited answer; the Citation shows the source.
        ask("How long is the X200 warranty?", Regex("24"))
        compose.onAllNodes(hasText("[1]")).onFirst().performClick()
        compose.waitUntil(10_000) { exists(hasText("X200", substring = true)) && exists(hasText("OK")) }
        compose.onNodeWithText("OK").performClick()

        // 3. Second language answered in that language.
        ask("¿Cuánto tiempo tengo para devolver el X200?", Regex("30"))

        // 4. Follow-up using history.
        ask("And how do I reset it?", Regex("ten|10", RegexOption.IGNORE_CASE))

        // 5. Fallback: configured text, no Citations.
        ask("What is the capital city of Mongolia?", Regex("couldn't find"))

        // 6. Stop mid-stream returns to idle without an error.
        compose.onNode(hasSetTextAction()).performTextInput("Explain everything about the X200 warranty, reset and returns in detail.")
        compose.onNodeWithText("Send").performClick()
        if (runCatching { compose.waitUntil(5_000) { exists(hasText("Stop")) } }.isSuccess) {
            compose.onNodeWithText("Stop").performClick()
        }
        compose.waitUntil(answerWait) { exists(hasText("Send")) }
        check(!exists(hasText("Retry"))) { "stop surfaced an error" }

        // 7. Feedback on a visible answer.
        compose.onAllNodes(hasContentDescription("Helpful")).onFirst().performClick()
        compose.waitUntil(10_000) { exists(hasText("👍✓")) }

        // 8. Restart keeps the Conversation (history from the server, scrolled to the latest turn).
        scenario.close()
        launch()
        compose.waitUntil(30_000) { exists(hasText("Explain everything about the X200", substring = true)) }
        compose.waitUntil(30_000) { exists(answerMatching(Regex("."))) }
    }
}
