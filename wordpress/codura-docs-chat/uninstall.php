<?php
/**
 * Uninstall: remove every option this plugin created.
 *
 * @package CoduraDocsChat
 */

if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

delete_option( 'codura_chat_options' );
delete_site_option( 'codura_chat_options' );
