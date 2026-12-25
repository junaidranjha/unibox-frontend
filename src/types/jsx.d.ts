import type { JSX as ReactJSX } from 'react';

/** React 19 removed the global `JSX` type. The components use it for their return types. */
declare global {
  namespace JSX {
    type Element = ReactJSX.Element;
  }
}
