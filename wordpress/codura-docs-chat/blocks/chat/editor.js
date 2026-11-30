/**
 * Editor UI for the `codura/chat` block. Plain script on WordPress globals (no build step); the
 * front end is rendered server-side by the [codura_chat] shortcode.
 */
( function ( wp ) {
	const { registerBlockType } = wp.blocks;
	const { createElement: el } = wp.element;
	const { __ } = wp.i18n;
	const { InspectorControls, useBlockProps } = wp.blockEditor;
	const { PanelBody, TextControl, SelectControl, RangeControl } = wp.components;

	const LANGS = [ '', 'en', 'hi', 'es', 'fr', 'de', 'ar', 'zh' ];

	registerBlockType( 'codura/chat', {
		edit( { attributes, setAttributes } ) {
			const props = useBlockProps( {
				style: {
					border: '1px dashed #8c8f94',
					borderRadius: 8,
					padding: 16,
					minHeight: Math.min( attributes.height || 600, 240 ),
				},
			} );
			return el(
				'div',
				props,
				el(
					InspectorControls,
					null,
					el(
						PanelBody,
						{ title: __( 'Chat', 'codura-docs-chat' ) },
						el( TextControl, {
							label: __( 'Title', 'codura-docs-chat' ),
							value: attributes.title,
							onChange: ( v ) => setAttributes( { title: v } ),
						} ),
						el( SelectControl, {
							label: __( 'Interface language', 'codura-docs-chat' ),
							value: attributes.lang,
							options: LANGS.map( ( v ) => ( { value: v, label: v || __( 'Site setting', 'codura-docs-chat' ) } ) ),
							onChange: ( v ) => setAttributes( { lang: v } ),
						} ),
						el( TextControl, {
							label: __( 'Accent colour', 'codura-docs-chat' ),
							value: attributes.accent,
							placeholder: '#2563eb',
							onChange: ( v ) => setAttributes( { accent: v } ),
						} ),
						el( RangeControl, {
							label: __( 'Height (px)', 'codura-docs-chat' ),
							min: 320,
							max: 1200,
							value: attributes.height,
							onChange: ( v ) => setAttributes( { height: v } ),
						} )
					)
				),
				el( 'strong', null, __( 'Codura Chat', 'codura-docs-chat' ) ),
				el( 'p', null, __( 'Visitors see the live chat here. It answers from your documents in their language.', 'codura-docs-chat' ) )
			);
		},
		save() {
			return null;
		},
	} );
} )( window.wp );
