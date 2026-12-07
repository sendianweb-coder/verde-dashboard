// biome-ignore-all lint/correctness/noUndeclaredDependencies: Skill template; install matching AG Grid packages before integration.
"use client";

import { useMemo } from "react";

import {
  type CellEditRequestEvent,
  ClientSideRowModelModule,
  type ColDef,
  enableDevValidations,
  type GetRowIdParams,
  NumberEditorModule,
  NumberFilterModule,
  SelectEditorModule,
  TextEditorModule,
  TextFilterModule,
  themeQuartz,
} from "ag-grid-community";
import { AgGridProvider, AgGridReact } from "ag-grid-react";

if (process.env.NODE_ENV !== "production") {
  enableDevValidations();
}

const modules = [
  ClientSideRowModelModule,
  TextEditorModule,
  NumberEditorModule,
  SelectEditorModule,
  TextFilterModule,
  NumberFilterModule,
];

const theme = themeQuartz.withParams({ spacing: 6, rowHeight: 36, headerHeight: 40 });
const statusOptions = ["Draft", "Approved", "Rejected"];
const currency = new Intl.NumberFormat("en-QA", { style: "currency", currency: "QAR" });
const defaultColDef: ColDef<ErpRow> = { sortable: true, filter: "agTextColumnFilter", resizable: true };
const getRowId = ({ data }: GetRowIdParams<ErpRow>) => data.id;

export type ErpRow = {
  id: string;
  name: string;
  status: "Draft" | "Approved" | "Rejected";
  qty: number;
  amount: number;
};

type Props = {
  rows: ErpRow[];
  // The client parent must validate, persist, report failures, and supply updated rows.
  onCellEditRequest?: (event: CellEditRequestEvent<ErpRow>) => void;
};

export default function ErpGrid({ rows, onCellEditRequest }: Props) {
  const editable = Boolean(onCellEditRequest);
  const columnDefs = useMemo<ColDef<ErpRow>[]>(
    () => [
      { field: "id", headerName: "ID", width: 110 },
      { field: "name", headerName: "Name", flex: 1, minWidth: 180, editable, cellEditor: "agTextCellEditor" },
      {
        field: "status",
        headerName: "Status",
        width: 150,
        editable,
        cellEditor: "agSelectCellEditor",
        cellEditorParams: { values: statusOptions },
      },
      {
        field: "qty",
        headerName: "Quantity",
        width: 120,
        type: "rightAligned",
        editable,
        filter: "agNumberColumnFilter",
        cellEditor: "agNumberCellEditor",
        cellEditorParams: { min: 0 },
      },
      {
        field: "amount",
        headerName: "Amount",
        width: 150,
        type: "rightAligned",
        filter: "agNumberColumnFilter",
        valueFormatter: ({ value }) => currency.format(value ?? 0),
      },
    ],
    [editable],
  );

  return (
    <AgGridProvider modules={modules}>
      <section aria-label="ERP records" style={{ height: 480, width: "100%", minWidth: 0 }}>
        <AgGridReact<ErpRow>
          theme={theme}
          rowData={rows}
          columnDefs={columnDefs}
          defaultColDef={defaultColDef}
          getRowId={getRowId}
          readOnlyEdit
          singleClickEdit
          stopEditingWhenCellsLoseFocus
          onCellEditRequest={onCellEditRequest}
        />
      </section>
    </AgGridProvider>
  );
}
