Bold cuts (Latin) of the story fonts in lib/fonts.ts, used when print draws a
**bold** word. Taken from the @fontsource packages of the same Google Fonts (SIL
Open Font License). Each file's family name is changed to "FS Bold <font>" so a
page's regular text can never pick the bold file up by accident.

Fredoka uses its medium (500) cut; its 700 is too heavy at story size. The rest
are 700. The weight itself is set in storyBoldWeight (packages/core).

Fonts without a file here have no bold cut (Patrick Hand, Architects Daughter,
Pacifico) or are already bold (Amatic SC); they are thickened with an outline.
