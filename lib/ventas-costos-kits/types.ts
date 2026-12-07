export type KitComponent = {
  docEntry: number; parentLine: number; line: number; code: string; description: string;
  quantity: number | null; sales: number | null; unitCost: number | null; cost: number | null; taxOnly: string;
};

export type KitRow = {
  docEntry: number; line: number; invoice: number; series: number; date: string;
  customerCode: string; customer: string; code: string; description: string; isKit: boolean;
  quantity: number | null; sales: number | null; unitCost: number | null;
  headerCost: number | null; componentsCost: number | null; cost: number | null;
  difference: number | null; percent: number | null; discount: number | null;
  status: string; pending: boolean; currency: string;
  senior: string; junior: string; zone: string; territory: string; customerGroup: string;
  customerSubgroup: string; storeCode: string; store: string; costCenter: string;
  itemGroup: string; family: string; project: string; city: string; phone: string;
  components: KitComponent[];
};

export type KitPayload = {
  rows: KitRow[];
  summary: {
    total: number; pending: number; kits: number; sales: number; cost: number;
    difference: number; percent: number | null; excludedByDimensions: number;
  };
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  period: { from: string; to: string }; source: "sql-server"; updatedAt: string;
};
