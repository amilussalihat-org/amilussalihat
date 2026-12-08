import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { AppShellContent } from "./App";

export function renderHomeHtml(): string {
  return renderToString(
    <StrictMode>
      <StaticRouter location="/">
        <AppShellContent />
      </StaticRouter>
    </StrictMode>
  );
}
