<?php
/**
 * Front end: site-wide launcher with page rules, `[codura_chat]` shortcode and the `codura/chat`
 * block (server-side rendered through the shortcode).
 *
 * @package CoduraDocsChat
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Public-facing output.
 */
final class Codura_Chat_Frontend {

	/**
	 * Whether an inline chat was rendered on this request (the launcher then stays hidden).
	 *
	 * @var bool
	 */
	private static $inline_rendered = false;

	/**
	 * Register hooks.
	 */
	public static function init(): void {
		add_shortcode( 'codura_chat', array( __CLASS__, 'shortcode' ) );
		add_action( 'wp_footer', array( __CLASS__, 'launcher' ) );
		add_action( 'init', array( __CLASS__, 'register_block' ) );
	}

	/**
	 * Print the launcher in the footer when the page rules allow it.
	 */
	public static function launcher(): void {
		if ( self::$inline_rendered ) {
			return;
		}
		$options = Codura_Chat_Options::get();
		$post    = get_queried_object();
		$id      = is_singular() ? (int) get_queried_object_id() : 0;
		$slug    = ( is_singular() && $post instanceof WP_Post ) ? (string) $post->post_name : '';
		if ( ! Codura_Chat_Options::shows_on( $options, $id, $slug ) ) {
			return;
		}
		Codura_Chat_Render::enqueue( $options ); // wp_footer runs before footer scripts print.
		echo Codura_Chat_Render::element( $options, 'launcher' ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- every attribute is escaped in element().
	}

	/**
	 * `[codura_chat title="…" lang="hi" accent="#0055ff" height="600"]`.
	 *
	 * @param array<string, string>|string $atts Shortcode attributes.
	 * @return string
	 */
	public static function shortcode( $atts ): string {
		$atts    = shortcode_atts(
			array(
				'title'  => null,
				'lang'   => null,
				'accent' => null,
				'height' => '600',
			),
			is_array( $atts ) ? $atts : array(),
			'codura_chat'
		);
		$options = Codura_Chat_Options::get();
		$html    = Codura_Chat_Render::element( $options, 'inline', array_filter( $atts, 'is_string' ) );
		if ( '' === $html ) {
			return current_user_can( 'manage_options' )
				? '<p>' . esc_html__( 'Codura Chat: add the API URL and Channel Key under Settings → Codura Chat.', 'codura-docs-chat' ) . '</p>'
				: '';
		}
		self::$inline_rendered = true;
		Codura_Chat_Render::enqueue( $options );
		return $html;
	}

	/**
	 * The block wraps the shortcode, so both render identically.
	 */
	public static function register_block(): void {
		if ( ! function_exists( 'register_block_type' ) ) {
			return;
		}
		register_block_type(
			CODURA_CHAT_DIR . 'blocks/chat',
			array(
				'render_callback' => static function ( array $attributes ): string {
					$atts = array();
					foreach ( array( 'title', 'lang', 'accent' ) as $key ) {
						if ( ! empty( $attributes[ $key ] ) && is_string( $attributes[ $key ] ) ) {
							$atts[ $key ] = $attributes[ $key ];
						}
					}
					$atts['height'] = isset( $attributes['height'] ) ? (string) absint( $attributes['height'] ) : '600';
					return self::shortcode( $atts );
				},
			)
		);
	}
}
