<?php
/**
 * Settings → Codura Chat (manage_options, Settings API nonces, sanitised on save; SEC-14).
 *
 * "Test connection" calls GET /api/v1/channel/config server-side with the saved key. Set the
 * CODURA_CHAT_SERVER_API_URL constant when WordPress reaches the API by another address than
 * browsers do (e.g. inside docker compose).
 *
 * @package CoduraDocsChat
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Admin settings screen.
 */
final class Codura_Chat_Settings {

	const PAGE   = 'codura-chat';
	const ACTION = 'codura_chat_test';

	/**
	 * Register hooks.
	 */
	public static function init(): void {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ) );
		add_action( 'admin_init', array( __CLASS__, 'register' ) );
		add_action( 'admin_post_' . self::ACTION, array( __CLASS__, 'test_connection' ) );
	}

	/**
	 * Link from the Plugins list.
	 *
	 * @param array<int, string> $links Existing links.
	 * @return array<int, string>
	 */
	public static function action_links( array $links ): array {
		$url = admin_url( 'options-general.php?page=' . self::PAGE );
		array_unshift( $links, '<a href="' . esc_url( $url ) . '">' . esc_html__( 'Settings', 'codura-docs-chat' ) . '</a>' );
		return $links;
	}

	/**
	 * Add the page under Settings.
	 */
	public static function menu(): void {
		add_options_page(
			__( 'Codura Chat', 'codura-docs-chat' ),
			__( 'Codura Chat', 'codura-docs-chat' ),
			'manage_options',
			self::PAGE,
			array( __CLASS__, 'page' )
		);
	}

	/**
	 * Register the option with its sanitiser.
	 */
	public static function register(): void {
		register_setting(
			self::PAGE,
			Codura_Chat_Options::OPTION,
			array(
				'type'              => 'array',
				'sanitize_callback' => array( 'Codura_Chat_Options', 'sanitize' ),
				'default'           => Codura_Chat_Options::defaults(),
			)
		);
	}

	/**
	 * Server-side base URL for API calls from WordPress itself.
	 *
	 * @param array<string, mixed> $options Plugin options.
	 * @return string
	 */
	public static function server_api_url( array $options ): string {
		if ( defined( 'CODURA_CHAT_SERVER_API_URL' ) && is_string( CODURA_CHAT_SERVER_API_URL ) && '' !== CODURA_CHAT_SERVER_API_URL ) {
			return untrailingslashit( CODURA_CHAT_SERVER_API_URL );
		}
		return (string) $options['api_url'];
	}

	/**
	 * Check the saved key against the public Chat API, then redirect back with the result.
	 */
	public static function test_connection(): void {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'You are not allowed to do this.', 'codura-docs-chat' ), 403 );
		}
		check_admin_referer( self::ACTION );
		$options = Codura_Chat_Options::get();
		$result  = 'missing';
		$detail  = '';
		if ( '' !== $options['channel_key'] && '' !== $options['api_url'] ) {
			$response = wp_remote_get(
				self::server_api_url( $options ) . '/api/v1/channel/config',
				array(
					'timeout' => 10,
					'headers' => array(
						'Authorization'    => 'Bearer ' . $options['channel_key'],
						'X-Codura-Visitor' => 'wp-admin-connection-test',
					),
				)
			);
			if ( is_wp_error( $response ) ) {
				$result = 'unreachable';
				$detail = $response->get_error_message();
			} else {
				$code = (int) wp_remote_retrieve_response_code( $response );
				$body = json_decode( (string) wp_remote_retrieve_body( $response ), true );
				if ( 200 === $code && isset( $body['assistant']['name'] ) ) {
					$result = 'ok';
					$detail = (string) $body['assistant']['name'];
				} else {
					$result = 'error';
					$detail = isset( $body['error']['message'] ) ? (string) $body['error']['message'] : 'HTTP ' . $code;
				}
			}
		}
		set_transient( 'codura_chat_test_' . get_current_user_id(), array( $result, mb_substr( $detail, 0, 200 ) ), 60 );
		wp_safe_redirect( admin_url( 'options-general.php?page=' . self::PAGE ) );
		exit;
	}

	/**
	 * Render the settings page.
	 */
	public static function page(): void {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		$o      = Codura_Chat_Options::get();
		$name   = Codura_Chat_Options::OPTION;
		$test   = get_transient( 'codura_chat_test_' . get_current_user_id() );
		$labels = array(
			'auto' => __( 'Visitor\'s browser language', 'codura-docs-chat' ),
			'en'   => 'English',
			'hi'   => 'हिन्दी',
			'es'   => 'Español',
			'fr'   => 'Français',
			'de'   => 'Deutsch',
			'ar'   => 'العربية',
			'zh'   => '中文',
		);
		delete_transient( 'codura_chat_test_' . get_current_user_id() );
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Codura Chat', 'codura-docs-chat' ); ?></h1>
			<p><?php esc_html_e( 'Create a WordPress Channel Key in the Codura Docs Admin Console (Channels & keys) and add this site\'s address to its Allowed Origins.', 'codura-docs-chat' ); ?></p>
			<?php if ( is_array( $test ) ) : ?>
				<?php if ( 'ok' === $test[0] ) : ?>
					<div class="notice notice-success"><p><?php echo esc_html( sprintf( /* translators: %s: assistant name */ __( 'Connected to "%s".', 'codura-docs-chat' ), $test[1] ) ); ?></p></div>
				<?php elseif ( 'missing' === $test[0] ) : ?>
					<div class="notice notice-warning"><p><?php esc_html_e( 'Save an API URL and a Channel Key first.', 'codura-docs-chat' ); ?></p></div>
				<?php else : ?>
					<div class="notice notice-error"><p><?php echo esc_html( sprintf( /* translators: %s: error */ __( 'Connection failed: %s', 'codura-docs-chat' ), $test[1] ) ); ?></p></div>
				<?php endif; ?>
			<?php endif; ?>
			<form method="post" action="options.php">
				<?php settings_fields( self::PAGE ); ?>
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row"><label for="codura-api"><?php esc_html_e( 'API URL', 'codura-docs-chat' ); ?></label></th>
						<td><input id="codura-api" class="regular-text" type="url" name="<?php echo esc_attr( $name ); ?>[api_url]" value="<?php echo esc_attr( $o['api_url'] ); ?>" placeholder="https://chat.example.com" /></td>
					</tr>
					<tr>
						<th scope="row"><label for="codura-key"><?php esc_html_e( 'Channel Key', 'codura-docs-chat' ); ?></label></th>
						<td><input id="codura-key" class="regular-text code" name="<?php echo esc_attr( $name ); ?>[channel_key]" value="<?php echo esc_attr( $o['channel_key'] ); ?>" placeholder="pk_…" autocomplete="off" />
						<p class="description"><?php esc_html_e( 'A publishable key (pk_…). Never paste a secret key here.', 'codura-docs-chat' ); ?></p></td>
					</tr>
					<tr>
						<th scope="row"><?php esc_html_e( 'Site-wide launcher', 'codura-docs-chat' ); ?></th>
						<td>
							<label><input type="radio" name="<?php echo esc_attr( $name ); ?>[mode]" value="launcher" <?php checked( 'launcher', $o['mode'] ); ?> /> <?php esc_html_e( 'Show the chat button', 'codura-docs-chat' ); ?></label><br />
							<label><input type="radio" name="<?php echo esc_attr( $name ); ?>[mode]" value="none" <?php checked( 'none', $o['mode'] ); ?> /> <?php esc_html_e( 'Only where I add the [codura_chat] shortcode or block', 'codura-docs-chat' ); ?></label>
						</td>
					</tr>
					<tr>
						<th scope="row"><label for="codura-position"><?php esc_html_e( 'Position', 'codura-docs-chat' ); ?></label></th>
						<td><select id="codura-position" name="<?php echo esc_attr( $name ); ?>[position]">
							<option value="right" <?php selected( 'right', $o['position'] ); ?>><?php esc_html_e( 'Bottom right', 'codura-docs-chat' ); ?></option>
							<option value="left" <?php selected( 'left', $o['position'] ); ?>><?php esc_html_e( 'Bottom left', 'codura-docs-chat' ); ?></option>
						</select></td>
					</tr>
					<tr>
						<th scope="row"><label for="codura-title"><?php esc_html_e( 'Title', 'codura-docs-chat' ); ?></label></th>
						<td><input id="codura-title" class="regular-text" maxlength="80" name="<?php echo esc_attr( $name ); ?>[title]" value="<?php echo esc_attr( $o['title'] ); ?>" placeholder="<?php esc_attr_e( 'Default: the Assistant\'s name', 'codura-docs-chat' ); ?>" /></td>
					</tr>
					<tr>
						<th scope="row"><label for="codura-accent"><?php esc_html_e( 'Accent colour', 'codura-docs-chat' ); ?></label></th>
						<td><input id="codura-accent" type="text" maxlength="7" name="<?php echo esc_attr( $name ); ?>[accent]" value="<?php echo esc_attr( $o['accent'] ); ?>" placeholder="#2563eb" /></td>
					</tr>
					<tr>
						<th scope="row"><label for="codura-lang"><?php esc_html_e( 'Interface language', 'codura-docs-chat' ); ?></label></th>
						<td><select id="codura-lang" name="<?php echo esc_attr( $name ); ?>[language]">
							<?php foreach ( $labels as $code => $label ) : ?>
								<option value="<?php echo esc_attr( $code ); ?>" <?php selected( $code, $o['language'] ); ?>><?php echo esc_html( $label ); ?></option>
							<?php endforeach; ?>
						</select>
						<p class="description"><?php esc_html_e( 'Visitors can always ask in any language; answers come back in the language they asked in.', 'codura-docs-chat' ); ?></p></td>
					</tr>
					<tr>
						<th scope="row"><?php esc_html_e( 'Show on', 'codura-docs-chat' ); ?></th>
						<td>
							<label><input type="radio" name="<?php echo esc_attr( $name ); ?>[show_on]" value="all" <?php checked( 'all', $o['show_on'] ); ?> /> <?php esc_html_e( 'All pages', 'codura-docs-chat' ); ?></label><br />
							<label><input type="radio" name="<?php echo esc_attr( $name ); ?>[show_on]" value="include" <?php checked( 'include', $o['show_on'] ); ?> /> <?php esc_html_e( 'Only these pages', 'codura-docs-chat' ); ?></label>
							<input class="regular-text" name="<?php echo esc_attr( $name ); ?>[include_pages]" value="<?php echo esc_attr( $o['include_pages'] ); ?>" placeholder="<?php esc_attr_e( 'ids or slugs, comma separated', 'codura-docs-chat' ); ?>" /><br />
							<label><input type="radio" name="<?php echo esc_attr( $name ); ?>[show_on]" value="exclude" <?php checked( 'exclude', $o['show_on'] ); ?> /> <?php esc_html_e( 'All pages except', 'codura-docs-chat' ); ?></label>
							<input class="regular-text" name="<?php echo esc_attr( $name ); ?>[exclude_pages]" value="<?php echo esc_attr( $o['exclude_pages'] ); ?>" placeholder="<?php esc_attr_e( 'ids or slugs, comma separated', 'codura-docs-chat' ); ?>" />
						</td>
					</tr>
				</table>
				<?php submit_button(); ?>
			</form>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="<?php echo esc_attr( self::ACTION ); ?>" />
				<?php wp_nonce_field( self::ACTION ); ?>
				<?php submit_button( __( 'Test connection', 'codura-docs-chat' ), 'secondary', 'codura-test', false ); ?>
			</form>
			<p><?php esc_html_e( 'Inline chat on a page: add the "Codura Chat" block or the shortcode', 'codura-docs-chat' ); ?> <code>[codura_chat height="600"]</code>.</p>
		</div>
		<?php
	}
}
