import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';
import { publicAssetPath } from '@/config/publicPath';

export default function RootHtml({ children }: PropsWithChildren) {
  const { headNodes, bodyNodes, htmlAttributes, bodyAttributes } = useServerDocumentContext();
  return (
    <html {...htmlAttributes} lang="zh-CN" className="dark">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover"
        />
        <link rel="stylesheet" href={publicAssetPath('/fonts/fonts.css')} />
        <link
          rel="prefetch"
          as="script"
          href={publicAssetPath('/tradingview/charting_library/charting_library.js')}
        />
        <ScrollViewStyleReset />
        <style
          dangerouslySetInnerHTML={{
            __html: `
              html, body, #root {
                background-color: #0d0d16;
                color: #e4e1ee;
                font-family: 'Inter', system-ui, -apple-system, sans-serif;
                overscroll-behavior: none;
                -webkit-font-smoothing: antialiased;
              }
              ::-webkit-scrollbar {
                width: 0px;
                height: 0px;
                display: none;
              }
              [role="button"], [role="tab"], input { touch-action: manipulation; }
              [role="button"]:active, [role="tab"]:active { opacity: .78; }
              :focus-visible { outline: 2px solid #ddb7ff; outline-offset: 3px; }
              [aria-disabled="true"] { opacity: .45; }
              [data-testid="vault-scroll"] { scrollbar-width: none; }
              [data-testid="vault-scroll"] * { box-sizing: border-box; }
              div[dir="auto"] { font-family: inherit; }
              @media (prefers-reduced-motion: reduce) {
                *, *::before, *::after { animation: none !important; transition: none !important; }
              }
            `,
          }}
        />
        {headNodes}
      </head>
      <body {...bodyAttributes}>{children}{bodyNodes}</body>
    </html>
  );
}
