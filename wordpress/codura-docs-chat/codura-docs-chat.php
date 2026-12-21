<?php
/**
 * Plugin Name:       Codura Docs Chat
 * Description:       Answers your visitors' questions from your own documents, in their language, with citations. Adds the Codura Docs chat Widget to your site.
 * Version:           1.0.0
 * Requires at least: 6.3
 * Requires PHP:      8.1
 * Author:            Codura Docs
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       codura-docs-chat
 *
 * @package CoduraDocsChat
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'CODURA_CHAT_VERSION', '1.0.0' );
define( 'CODURA_CHAT_FILE', __FILE__ );
define( 'CODURA_CHAT_DIR', plugin_dir_path( __FILE__ ) );
define( 'CODURA_CHAT_URL', plugin_dir_url( __FILE__ ) );

require_once CODURA_CHAT_DIR . 'includes/class-options.php';
require_once CODURA_CHAT_DIR . 'includes/class-render.php';
require_once CODURA_CHAT_DIR . 'includes/class-settings.php';
require_once CODURA_CHAT_DIR . 'includes/class-frontend.php';

add_action( 'plugins_loaded', array( 'Codura_Chat_Frontend', 'init' ) );
add_action( 'plugins_loaded', array( 'Codura_Chat_Settings', 'init' ) );
add_filter(
	'plugin_action_links_' . plugin_basename( __FILE__ ),
	array( 'Codura_Chat_Settings', 'action_links' )
);
