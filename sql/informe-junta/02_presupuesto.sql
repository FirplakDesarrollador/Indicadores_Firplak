/* Informe de junta del canal propio, hoja 1 (F2: venta vs. presupuesto).
   Tabla de presupuesto mensual por subgrupo, cargada desde el archivo de la solicitante (Comercial).
   Ficha: llm-wiki/proyectos/informe-junta-canal-propio.md (decisión D6).

   La API (GET /api/v1/informe-junta/facturacion) lee esta tabla si existe; si no existe, el presupuesto va vacío.
   Permisos: la API lee con db_datareader (el usuario informes ya lo tiene). No hay SP.
   Rollback: DROP TABLE dbo.Presupuesto_canal_propio; la API vuelve a responder sin presupuesto.

   Ejecuta TI en Planos_Symphony. */
USE Planos_Symphony;
GO

IF OBJECT_ID(N'dbo.Presupuesto_canal_propio', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.Presupuesto_canal_propio (
    Anio          int            NOT NULL,
    Mes           tinyint        NOT NULL CONSTRAINT CK_Presupuesto_canal_propio_Mes CHECK (Mes BETWEEN 1 AND 12),
    -- Mismos nombres que usa la API: 'Firplak Home' (salas) o 'E-commerce'.
    Subgrupo      nvarchar(20)   NOT NULL CONSTRAINT CK_Presupuesto_canal_propio_Subgrupo CHECK (Subgrupo IN (N'Firplak Home', N'E-commerce')),
    -- Pesos colombianos, sin IVA, en la misma base que la venta neta de Informe_ventas.
    Valor         decimal(19, 2) NOT NULL,
    FechaCarga    datetime2(0)   NOT NULL CONSTRAINT DF_Presupuesto_canal_propio_FechaCarga DEFAULT SYSDATETIME(),
    CONSTRAINT PK_Presupuesto_canal_propio PRIMARY KEY (Anio, Mes, Subgrupo)
  );
END
GO

/* Carga. Reemplaza los valores de ejemplo con los del archivo de la solicitante (una fila por mes y subgrupo).
   Para corregir un mes, vuelve a correr el MERGE con el valor nuevo.

MERGE dbo.Presupuesto_canal_propio AS t
USING (VALUES
  (2026, 1, N'Firplak Home', 0.00),
  (2026, 1, N'E-commerce',   0.00)
  -- … una fila por mes y subgrupo
) AS s (Anio, Mes, Subgrupo, Valor)
ON t.Anio = s.Anio AND t.Mes = s.Mes AND t.Subgrupo = s.Subgrupo
WHEN MATCHED THEN UPDATE SET Valor = s.Valor, FechaCarga = SYSDATETIME()
WHEN NOT MATCHED THEN INSERT (Anio, Mes, Subgrupo, Valor) VALUES (s.Anio, s.Mes, s.Subgrupo, s.Valor);
*/

-- Validación: presupuesto cargado frente a la venta neta del mismo mes (misma base que la API).
SELECT p.Anio, p.Mes, p.Subgrupo,
       CAST(p.Valor / 1e6 AS decimal(18, 1)) AS PresupuestoMillones,
       CAST(SUM(v.ValorTotal) / 1e6 AS decimal(18, 1)) AS VentaMillones
FROM dbo.Presupuesto_canal_propio AS p
LEFT JOIN dbo.Informe_ventas AS v
  ON YEAR(v.FechaContabilizacion) = p.Anio AND MONTH(v.FechaContabilizacion) = p.Mes
 AND v.Empresa = N'Firplak' AND LTRIM(RTRIM(v.GrupoCliente)) = N'Canal B2C'
 AND CASE WHEN LTRIM(RTRIM(v.SubgrupoCliente)) = N'Firplak Home' THEN N'Firplak Home'
          WHEN LTRIM(RTRIM(v.SubgrupoCliente)) = N'e-commerce' THEN N'E-commerce' END = p.Subgrupo
GROUP BY p.Anio, p.Mes, p.Subgrupo, p.Valor
ORDER BY p.Anio, p.Mes, p.Subgrupo;
