<?php
/**
 * Renders the `<codura-chat>` element with escaped attributes (SEC-14) and enqueues widget.js.
 *
 * @package CoduraDocsChat
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Element markup shared by the launcher, the shortcode and the block.
 */
final class Codura_Chat_Render {

	/**
	 * Build the element. `$overrides` come from shortcode/block attributes and are validated here.
	 *
	 * @param array<string, mixed>  $options   Plugin options.
	 * @param string                $mode      'launcher' or 'inline'.
	 * @param array<string, string> $overrides title, lang, accent, position, height.
	 * @return string
	 */
	public static function element( array $options, string $mode, array $overrides = array() ): string {
		if ( '' === $options['channel_key'] || '' === $options['api_url'] ) {
			return '';
		}
		$title    = isset( $overrides['title'] ) ? sanitize_text_field( $overrides['title'] ) : (string) $options['title'];
		$language = isset( $overrides['lang'] ) ? (string) $overrides['lang'] : (string) $options['language'];
		$language = in_array( $language, Codura_Chat_Options::LANGUAGES, true ) ? $language : 'auto';
		$accent   = isset( $overrides['accent'] ) ? sanitize_hex_color( $overrides['accent'] ) : (string) $options['accent'];
		$position = isset( $overrides['position'] ) ? (string) $overrides['position'] : (string) $options['position'];
		$height   = isset( $overrides['height'] ) ? absint( $overrides['height'] ) : 600;

		$attrs = array(
			'key'      => (string) $options['channel_key'],
			'api'      => (string) $options['api_url'],
			'mode'     => 'inline' === $mode ? 'inline' : 'launcher',
			'position' => 'left' === $position ? 'left' : 'right',
		);
		if ( '' !== $title ) {
			$attrs['title'] = $title;
		}
		if ( 'auto' !== $language ) {
			$attrs['lang'] = $language;
		}
		if ( $accent ) {
			$attrs['accent'] = $accent;
		}

		$html = '<codura-chat';
		foreach ( $attrs as $name => $value ) {
			$escaped = 'api' === $name ? esc_url( $value ) : esc_attr( $value );
			$html   .= ' ' . $name . '="' . $escaped . '"';
		}
		if ( 'inline' === $mode ) {
			$height = max( 320, min( 1200, $height > 0 ? $height : 600 ) );
			$html  .= ' style="display:block;height:' . $height . 'px"';
		}
		return $html . '></codura-chat>';
	}

	/**
	 * Enqueue the bundled Widget (falls back to the API's /widget/v1/widget.js).
	 *
	 * @param array<string, mixed> $options Plugin options.
	 */
	public static function enqueue( array $options ): void {
		$bundled = CODURA_CHAT_DIR . 'assets/widget.js';
		$src     = file_exists( $bundled )
			? CODURA_CHAT_URL . 'assets/widget.js'
			: $options['api_url'] . '/widget/v1/widget.js';
		wp_enqueue_script(
			'codura-chat-widget',
			$src,
			array(),
			CODURA_CHAT_VERSION,
			array(
				'strategy'  => 'defer',
				'in_footer' => true,
			)
		);
	}
}
