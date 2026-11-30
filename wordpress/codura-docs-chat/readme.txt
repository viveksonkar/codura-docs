=== Codura Docs Chat ===
Contributors: codura
Tags: chat, assistant, support, faq, multilingual
Requires at least: 6.3
Tested up to: 6.7
Requires PHP: 8.1
Stable tag: 1.0.0
License: GPL-2.0-or-later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Answers visitors' questions from your own documents, in the language they ask in, with citations.

== Description ==

Adds the Codura Docs chat to your site:

* a chat button on every page (or only on pages you choose),
* an inline chat with the "Codura Chat" block or the [codura_chat] shortcode,
* the interface in the visitor's language, with answers in the language they ask in.

The plugin stores only the API URL and a publishable Channel Key. Questions go from the visitor's
browser straight to your Codura Docs service.

== Installation ==

1. Plugins → Add New → Upload Plugin, choose codura-docs-chat-<version>.zip, then activate.
2. In the Codura Docs Admin Console, create a WordPress Channel Key and add your site's address
   (for example https://www.example.com) to its Allowed Origins.
3. Settings → Codura Chat: paste the API URL and the key, save, then click "Test connection".

== Shortcode ==

[codura_chat title="Help" lang="hi" accent="#0055ff" height="600"]

== Changelog ==

= 1.0.0 =
* First release: launcher with page rules, shortcode, block, connection test.
