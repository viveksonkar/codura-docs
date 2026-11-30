<?php
/**
 * Unit-test bootstrap: Brain Monkey stubs WordPress; real WordPress runs in the `wp` compose
 * profile and the Playwright parity test (M4-07).
 *
 * @package CoduraDocsChat
 */

require dirname( __DIR__ ) . '/vendor/autoload.php';

define( 'ABSPATH', __DIR__ . '/' );
define( 'CODURA_CHAT_VERSION', '1.0.0' );
define( 'CODURA_CHAT_DIR', dirname( __DIR__ ) . '/codura-docs-chat/' );
define( 'CODURA_CHAT_URL', 'https://site.test/wp-content/plugins/codura-docs-chat/' );

require CODURA_CHAT_DIR . 'includes/class-options.php';
require CODURA_CHAT_DIR . 'includes/class-render.php';
