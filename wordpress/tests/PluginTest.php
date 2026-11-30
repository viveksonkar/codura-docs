<?php
/**
 * Options sanitisation, page rules and escaped element output (SEC-14).
 *
 * @package CoduraDocsChat
 */

use Brain\Monkey;
use Brain\Monkey\Functions;
use PHPUnit\Framework\TestCase;

final class PluginTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		Functions\stubs(
			array(
				'sanitize_text_field' => static fn ( $v ) => trim( strip_tags( (string) $v ) ),
				'sanitize_title'      => static fn ( $v ) => strtolower( preg_replace( '/[^a-z0-9\-]+/i', '-', trim( (string) $v ) ) ?? '' ),
				'untrailingslashit'   => static fn ( $v ) => rtrim( (string) $v, '/\\' ),
				'esc_attr'            => static fn ( $v ) => htmlspecialchars( (string) $v, ENT_QUOTES ),
				'esc_url'             => static fn ( $v ) => htmlspecialchars( (string) $v, ENT_QUOTES ),
				'absint'              => static fn ( $v ) => abs( (int) $v ),
				'sanitize_hex_color'  => static fn ( $v ) => preg_match( '/^#([A-Fa-f0-9]{3}){1,2}$/', (string) $v ) ? $v : null,
				'esc_url_raw'         => static function ( $url, $protocols = null ) {
					$scheme = strtolower( (string) parse_url( (string) $url, PHP_URL_SCHEME ) );
					return in_array( $scheme, $protocols ?? array( 'http', 'https' ), true ) ? (string) $url : '';
				},
			)
		);
	}

	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	private function valid(): array {
		return Codura_Chat_Options::sanitize(
			array(
				'api_url'     => 'https://chat.example.com/',
				'channel_key' => 'pk_demo_widget_local_only_00000000000000000000000',
			)
		);
	}

	public function test_sanitize_keeps_only_valid_values(): void {
		$o = Codura_Chat_Options::sanitize(
			array(
				'api_url'     => 'javascript:alert(1)',
				'channel_key' => 'sk_live_secret_should_never_be_stored',
				'mode'        => 'evil',
				'position'    => 'top',
				'accent'      => 'red;background:url(x)',
				'language'    => 'xx',
				'show_on'     => 'whatever',
				'title'       => '<script>x</script>Help',
				'unknown'     => 'dropped',
			)
		);
		$this->assertSame( '', $o['api_url'] );
		$this->assertSame( '', $o['channel_key'], 'only publishable pk_ keys are accepted' );
		$this->assertSame( 'launcher', $o['mode'] );
		$this->assertSame( 'right', $o['position'] );
		$this->assertSame( '', $o['accent'] );
		$this->assertSame( 'auto', $o['language'] );
		$this->assertSame( 'all', $o['show_on'] );
		$this->assertStringNotContainsString( '<', $o['title'] );
		$this->assertArrayNotHasKey( 'unknown', $o );
		$this->assertSame( 'https://chat.example.com', $this->valid()['api_url'] );
	}

	public function test_page_rules(): void {
		$o = $this->valid();
		$this->assertTrue( Codura_Chat_Options::shows_on( $o, 5, 'pricing' ) );
		$o['show_on']       = 'include';
		$o['include_pages'] = Codura_Chat_Options::page_list( "12, contact\nfaq" );
		$this->assertSame( '12,contact,faq', $o['include_pages'] );
		$this->assertTrue( Codura_Chat_Options::shows_on( $o, 12, 'about' ) );
		$this->assertTrue( Codura_Chat_Options::shows_on( $o, 3, 'faq' ) );
		$this->assertFalse( Codura_Chat_Options::shows_on( $o, 3, 'about' ) );
		$o['show_on']       = 'exclude';
		$o['exclude_pages'] = 'checkout';
		$this->assertFalse( Codura_Chat_Options::shows_on( $o, 9, 'checkout' ) );
		$this->assertTrue( Codura_Chat_Options::shows_on( $o, 0, '' ) );
		$o['mode'] = 'none';
		$this->assertFalse( Codura_Chat_Options::shows_on( $o, 9, 'home' ) );
	}

	public function test_element_escapes_attributes_and_validates_overrides(): void {
		$o    = $this->valid();
		$html = Codura_Chat_Render::element(
			$o,
			'inline',
			array(
				'title'  => '"><img src=x onerror=alert(1)>',
				'lang'   => 'hi',
				'accent' => 'javascript:x',
				'height' => '99999',
			)
		);
		$this->assertStringStartsWith( '<codura-chat key="pk_demo_widget_local_only_', $html );
		$this->assertStringContainsString( 'api="https://chat.example.com"', $html );
		$this->assertStringContainsString( 'mode="inline"', $html );
		$this->assertStringContainsString( 'lang="hi"', $html );
		$this->assertStringNotContainsString( '<img', $html );
		$this->assertStringNotContainsString( 'accent=', $html );
		$this->assertStringContainsString( 'height:1200px', $html );
		$this->assertSame( 1, substr_count( $html, '<codura-chat' ) );
	}

	public function test_no_element_without_configuration(): void {
		$this->assertSame( '', Codura_Chat_Render::element( Codura_Chat_Options::defaults(), 'launcher' ) );
		$launcher = Codura_Chat_Render::element( $this->valid(), 'launcher' );
		$this->assertStringContainsString( 'mode="launcher"', $launcher );
		$this->assertStringNotContainsString( 'style=', $launcher );
	}
}
