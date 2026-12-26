import { Fragment } from 'react';
import { readFormatting, type Piece } from '@/lib/formatting';

/** A message with its links and WhatsApp formatting. */
export const FormattedText = ({ text }: { text: string }): JSX.Element => <Pieces pieces={readFormatting(text)} />;

function Pieces({ pieces }: { pieces: Piece[] }): JSX.Element {
  return (
    <>
      {pieces.map((piece, i) => (
        <Fragment key={i}>{show(piece)}</Fragment>
      ))}
    </>
  );
}

function show(piece: Piece): React.ReactNode {
  switch (piece.kind) {
    case 'text':
      return piece.text;
    case 'code':
      return <code>{piece.text}</code>;
    case 'link':
      return (
        <a href={piece.href} target="_blank" rel="noreferrer noopener">
          {piece.text}
        </a>
      );
    case 'bold':
      return (
        <strong>
          <Pieces pieces={piece.pieces} />
        </strong>
      );
    case 'italic':
      return (
        <em>
          <Pieces pieces={piece.pieces} />
        </em>
      );
    case 'strike':
      return (
        <s>
          <Pieces pieces={piece.pieces} />
        </s>
      );
  }
}
