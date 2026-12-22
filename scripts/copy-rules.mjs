import ts from 'typescript';

export const DISCLAIMER =
  'Content is for informational purposes only. Investinder does not facilitate investment transactions. This is not an offer of securities.';

/** plan.md section 9: words we do not use in the product, plus claims it forbids. */
const BANNED = [
  /\binvest now\b/i,
  /\bdeals?\b/i,
  /\bdeal[ -]?flow\b/i,
  /\brais(?:e|es|ed|ing)\b/i,
  /\breturns\b/i,
  /\boffer(?:s|ed|ing|ings)?\b/i,
  /\bopportunit(?:y|ies) to invest\b/i,
  /\binvestment opportunit(?:y|ies)\b/i,
  /\bvaluations?\b/i,
  /\bequity\b/i,
  /\bround size\b/i,
  /\bminimum che(?:que|ck)\b/i,
  /\bterm sheets?\b/i,
  /\btop picks?\b/i,
  /\bgood investments?\b/i,
  /\bAI score\b/i,
  /\bcannot be faked\b/i,
  /\btiktok\b/i,
  /\btinder\b/i,
];

/** Finds banned wording in string literals, templates and JSX text. Code and comments are ignored. */
export function findBannedCopy(fileName, source) {
  const kind = fileName.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
  const found = [];
  const visit = (node) => {
    const isModulePath =
      node.parent &&
      (ts.isImportDeclaration(node.parent) ||
        ts.isExportDeclaration(node.parent) ||
        ts.isExternalModuleReference(node.parent));
    if (
      (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node) || ts.isJsxText(node)) &&
      !isModulePath
    ) {
      const text = node.text.replace(/\s+/g, ' ').replaceAll(DISCLAIMER, '');
      for (const pattern of BANNED) {
        const match = text.match(pattern);
        if (!match) continue;
        const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
        found.push({ line: line + 1, word: match[0], text: text.trim().slice(0, 80) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}
