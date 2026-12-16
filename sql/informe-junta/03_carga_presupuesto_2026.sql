/* Carga del presupuesto 2026 del canal propio, generada del archivo "Presupuesto canal propio.xlsx" (hoja CILICO PROPIO).
   El archivo viene en millones de pesos; aquí va en pesos (× 1 000 000). Requiere la tabla de 02_presupuesto.sql.
   Ficha: llm-wiki/proyectos/informe-junta-canal-propio.md (D6). Volver a correr actualiza los valores (MERGE). */
USE Planos_Symphony;
GO

MERGE dbo.Presupuesto_canal_propio AS t
USING (VALUES
  (2026, 1, N'E-commerce', 282101185.31),
  (2026, 2, N'E-commerce', 303526591.79),
  (2026, 3, N'E-commerce', 307097492.87),
  (2026, 4, N'E-commerce', 310668393.95),
  (2026, 5, N'E-commerce', 321381097.19),
  (2026, 6, N'E-commerce', 299955690.71),
  (2026, 7, N'E-commerce', 289242987.47),
  (2026, 8, N'E-commerce', 292813888.55),
  (2026, 9, N'E-commerce', 292813888.55),
  (2026, 10, N'E-commerce', 307097492.87),
  (2026, 11, N'E-commerce', 289242987.47),
  (2026, 12, N'E-commerce', 274959383.15),
  (2026, 1, N'Firplak Home', 448463726.40),
  (2026, 2, N'Firplak Home', 482524262.58),
  (2026, 3, N'Firplak Home', 488201018.61),
  (2026, 4, N'Firplak Home', 493877774.64),
  (2026, 5, N'Firplak Home', 510908042.73),
  (2026, 6, N'Firplak Home', 476847506.55),
  (2026, 7, N'Firplak Home', 459817238.46),
  (2026, 8, N'Firplak Home', 465493994.49),
  (2026, 9, N'Firplak Home', 465493994.49),
  (2026, 10, N'Firplak Home', 488201018.61),
  (2026, 11, N'Firplak Home', 459817238.46),
  (2026, 12, N'Firplak Home', 437110214.34)
) AS s (Anio, Mes, Subgrupo, Valor)
ON t.Anio = s.Anio AND t.Mes = s.Mes AND t.Subgrupo = s.Subgrupo
WHEN MATCHED THEN UPDATE SET Valor = s.Valor, FechaCarga = SYSDATETIME()
WHEN NOT MATCHED THEN INSERT (Anio, Mes, Subgrupo, Valor) VALUES (s.Anio, s.Mes, s.Subgrupo, s.Valor);

-- Validación: debe dar 12 filas por subgrupo; total 2026 = 9 247,7 M (e-commerce 3 570,9 M y Firplak Home 5 676,8 M).
SELECT Subgrupo, COUNT(*) AS Meses, CAST(SUM(Valor) / 1e6 AS decimal(18, 1)) AS TotalMillones
FROM dbo.Presupuesto_canal_propio WHERE Anio = 2026 GROUP BY Subgrupo;
