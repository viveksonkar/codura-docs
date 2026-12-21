<?php
/**
 * Plugin options: defaults and sanitisation (SEC-14). Pure functions over arrays, unit-tested.
 *
 * @package CoduraDocsChat
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Option storage and validation.
 */
final class Codura_Chat_Options {

	const OPTION = 'codura_chat_options';

	const LANGUAGES = array( 'auto', 'en', 'hi', 'es', 'fr', 'de', 'ar', 'zh' );

	/**
	 * Defaults for every setting.
	 *
	 * @return array<string, mixed>
	 */
	public static function defaults(): array {
		return array(
			'api_url'       => '',
			'channel_key'   => '',
			'mode'          => 'launcher',
			'position'      => 'right',
			'title'         => '',
			'accent'        => '',
			'language'      => 'auto',
			'show_on'       => 'all',
			'include_pages' => '',
			'exclude_pages' => '',
		);
	}

	/**
	 * Stored options merged over the defaults.
	 *
	 * @return array<string, mixed>
	 */
	public static function get(): array {
		$stored = get_option( self::OPTION, array() );
		return array_merge( self::defaults(), is_array( $stored ) ? $stored : array() );
	}

	/**
	 * Sanitise a submitted settings array. Unknown keys are dropped.
	 *
	 * @param mixed $input Raw input from the settings form.
	 * @return array<string, mixed>
	 */
	public static function sanitize( $input ): array {
		$input = is_array( $input ) ? $input : array();
		$out   = self::defaults();

		$api            = isset( $input['api_url'] ) ? esc_url_raw( trim( (string) $input['api_url'] ), array( 'http', 'https' ) ) : '';
		$out['api_url'] = untrailingslashit( $api );

		$key                = isset( $input['channel_key'] ) ? sanitize_text_field( (string) $input['channel_key'] ) : '';
		$out['channel_key'] = preg_match( '/^pk_[A-Za-z0-9_\-]{10,120}$/', $key ) ? $key : '';

		$mode            = isset( $input['mode'] ) ? (string) $input['mode'] : '';
		$out['mode']     = in_array( $mode, array( 'launcher', 'none' ), true ) ? $mode : 'launcher';
		$position        = isset( $input['position'] ) ? (string) $input['position'] : '';
		$out['position'] = 'left' === $position ? 'left' : 'right';

		$out['title'] = isset( $input['title'] ) ? mb_substr( sanitize_text_field( (string) $input['title'] ), 0, 80 ) : '';

		$accent        = isset( $input['accent'] ) ? sanitize_hex_color( (string) $input['accent'] ) : '';
		$out['accent'] = $accent ? $accent : '';

		$language        = isset( $input['language'] ) ? (string) $input['language'] : 'auto';
		$out['language'] = in_array( $language, self::LANGUAGES, true ) ? $language : 'auto';

		$show_on        = isset( $input['show_on'] ) ? (string) $input['show_on'] : 'all';
		$out['show_on'] = in_array( $show_on, array( 'all', 'include', 'exclude' ), true ) ? $show_on : 'all';

		foreach ( array( 'include_pages', 'exclude_pages' ) as $field ) {
			$out[ $field ] = isset( $input[ $field ] ) ? self::page_list( (string) $input[ $field ] ) : '';
		}
		return $out;
	}

	/**
	 * Normalise a comma/newline separated list of page ids or slugs.
	 *
	 * @param string $raw User input.
	 * @return string
	 */
	public static function page_list( string $raw ): string {
		$items = preg_split( '/[\s,]+/', $raw );
		$items = is_array( $items ) ? $items : array();
		$clean = array();
		foreach ( $items as $item ) {
			$item = sanitize_title( $item );
			if ( '' !== $item && ! in_array( $item, $clean, true ) ) {
				$clean[] = $item;
			}
		}
		return implode( ',', array_slice( $clean, 0, 200 ) );
	}

	/**
	 * Whether the site-wide launcher shows on a page (by id or slug).
	 *
	 * @param array<string, mixed> $options Plugin options.
	 * @param int                  $page_id Current post id (0 when not singular).
	 * @param string               $slug    Current post slug.
	 * @return bool
	 */
	public static function shows_on( array $options, int $page_id, string $slug ): bool {
		if ( 'launcher' !== $options['mode'] || '' === $options['channel_key'] || '' === $options['api_url'] ) {
			return false;
		}
		$match = static function ( string $csv ) use ( $page_id, $slug ): bool {
			$items = '' === $csv ? array() : explode( ',', $csv );
			return ( $page_id > 0 && in_array( (string) $page_id, $items, true ) ) || ( '' !== $slug && in_array( $slug, $items, true ) );
		};
		if ( 'include' === $options['show_on'] ) {
			return $match( (string) $options['include_pages'] );
		}
		if ( 'exclude' === $options['show_on'] ) {
			return ! $match( (string) $options['exclude_pages'] );
		}
		return true;
	}
}
