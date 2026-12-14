( function ( blocks, element, editor, components ) {
	const el = element.createElement;
	blocks.registerBlockType( 'deskcup/reservas', {
		edit( { attributes, setAttributes } ) {
			return el( 'div', editor.useBlockProps(),
				el( components.Placeholder, {
					icon: 'coffee',
					label: 'Deskcup Reservas',
					instructions: 'En tu sitio aparecerá aquí el plano de mesas para reservar y pagar con CoDi.',
				}, el( components.TextControl, {
					label: 'Mostrar otra cafetería (opcional)',
					help: 'Si lo dejas vacío se usa la que elegiste en Deskcup > Ajustes.',
					value: attributes.cafe,
					onChange: ( cafe ) => setAttributes( { cafe } ),
					__nextHasNoMarginBottom: true,
				} ) )
			);
		},
		save: () => null,
	} );
} )( window.wp.blocks, window.wp.element, window.wp.blockEditor, window.wp.components );
