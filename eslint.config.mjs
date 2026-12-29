import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const compat = new FlatCompat({ baseDirectory: __dirname });

const eslintConfig = [
  {
    ignores: [".next/**", "node_modules/**", "out/**", "next-env.d.ts", "reporting-api/**"],
  },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    // Componentes copiados tal cual de la app de Manufactura (llm-wiki/proyectos/indicadores-manufactura.md): se dejan
    // como en el original para poder compararlos y sincronizarlos; estas reglas de estilo no se exigen ahí.
    // Cada módulo (informe) tiene su carpeta (components/manufactura/<módulo>, lib/manufactura/<módulo>); lo que comparten
    // varios módulos sigue en .../manufactura/app. El código propio del portal en la raíz de lib/manufactura sí se revisa.
    files: ["components/manufactura/*/**", "lib/manufactura/*/**"],
    linterOptions: { reportUnusedDisableDirectives: "off" },
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-non-null-asserted-optional-chain": "off",
      "react-hooks/exhaustive-deps": "off",
      "react/display-name": "off",
      "prefer-const": "off",
    },
  },
];

export default eslintConfig;
