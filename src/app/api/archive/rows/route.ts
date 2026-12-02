export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { archiveCellColors, archiveCellModifications, archiveRows, archiveSheets } from "@/db/schema";
import { asc, eq, and, inArray } from "drizzle-orm";
import { getUserFromHeaders } from "@/lib/auth";
import { resolveArchiveRowState, resolveArchiveStateSource } from "@/lib/archive-constants";

/**
 * GET /api/archive/rows?sheetId=1&q=&state=&page=1&pageSize=100
 * Ajouter all=1 pour renvoyer toute la feuille (filtres conservés), sans pagination.
 * Contenu d'une feuille d'archive : colonnes, préambule, lignes, états et
 * couleurs personnalisées de cellules.
 * Lecture : tout utilisateur authentifié.
 */
export async function GET(request: NextRequest) {
  const user = await getUserFromHeaders(request);
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const sp = new URL(request.url).searchParams;
  const sheetId = parseInt(sp.get("sheetId") || "");
  if (!Number.isFinite(sheetId)) return NextResponse.json({ error: "sheetId requis" }, { status: 400 });

  const q = (sp.get("q") || "").trim().toLowerCase();
  const stateFilter = (sp.get("state") || "").trim();
  const allRows = sp.get("all") === "1";
  const page = Math.max(1, parseInt(sp.get("page") || "1") || 1);
  const pageSize = Math.min(500, Math.max(10, parseInt(sp.get("pageSize") || "100") || 100));

  try {
    const [sheet] = await db.select().from(archiveSheets).where(eq(archiveSheets.id, sheetId)).limit(1);
    if (!sheet) return NextResponse.json({ error: "Feuille non trouvée" }, { status: 404 });

    const columns: string[] = safeParseArray(sheet.columns);
    const preamble: string[][] = sheet.preamble ? safeParseArray(sheet.preamble) : [];

    const rows = await db.select().from(archiveRows)
      .where(eq(archiveRows.sheetId, sheetId))
      .orderBy(asc(archiveRows.rowIndex));

    const resteIdx = sheet.resteColumnIndex;

    let mapped = rows.map((r) => {
      const cells: string[] = safeParseArray(r.cells);
      const resteRaw = resteIdx !== null && resteIdx !== undefined ? cells[resteIdx] : null;
      return {
        id: r.id,
        rowIndex: r.rowIndex,
        cells,
        // État manuel, état lu dans le fichier, état effectif et son origine
        // (priorité : manuel > fichier > Reste à livrer = 0 > aucun)
        stateOverride: r.stateOverride,
        stateDetected: r.stateDetected,
        state: resolveArchiveRowState(r.stateOverride, resteRaw, r.stateDetected),
        stateSource: resolveArchiveStateSource(r.stateOverride, resteRaw, r.stateDetected),
        updatedByName: r.updatedByName,
        cellColors: {} as Record<number, string>,
        // Colonnes modifiées par un commercial (affichées en violet)
        modifiedColumns: [] as number[],
      };
    });

    if (stateFilter) {
      mapped = stateFilter === "NONE"
        ? mapped.filter((r) => r.state === null)
        : mapped.filter((r) => r.state === stateFilter);
    }
    if (q.length >= 2) {
      mapped = mapped.filter((r) => r.cells.some((c) => (c || "").toLowerCase().includes(q)));
    }

    const total = mapped.length;
    const start = (page - 1) * pageSize;
    const paged = allRows ? mapped : mapped.slice(start, start + pageSize);

    // Ne lire les annotations que pour les lignes réellement renvoyées,
    // après filtres/pagination. Les cellules intégrales restent nécessaires
    // au filtre historique JS et à l'affichage complet all=1.
    const pageIds = paged.map(row=>row.id);
    const colors = pageIds.length ? await db.select().from(archiveCellColors).where(and(eq(archiveCellColors.sheetId, sheetId), inArray(archiveCellColors.rowId,pageIds))) : [];
    const colorsByRow = new Map<number, Record<number, string>>();
    for (const c of colors) {
      const entry = colorsByRow.get(c.rowId) || {};
      entry[c.columnIndex] = c.color;
      colorsByRow.set(c.rowId, entry);
    }

    const modifications = pageIds.length ? await db.select().from(archiveCellModifications).where(and(eq(archiveCellModifications.sheetId, sheetId), inArray(archiveCellModifications.rowId,pageIds))) : [];
    const modifiedByRow = new Map<number, number[]>();
    for (const m of modifications) {
      const list = modifiedByRow.get(m.rowId) || [];
      list.push(m.columnIndex);
      modifiedByRow.set(m.rowId, list);
    }

    for (const row of paged) {
      row.cellColors = colorsByRow.get(row.id) || {};
      row.modifiedColumns = (modifiedByRow.get(row.id) || []).sort((a,b)=>a-b);
    }

    return NextResponse.json({
      sheet: {
        id: sheet.id,
        name: sheet.name,
        sourceFilename: sheet.sourceFilename,
        rowCount: sheet.rowCount,
        importedByName: sheet.importedByName,
        createdAt: sheet.createdAt,
        resteColumnIndex: resteIdx,
        clientsColumnIndex: sheet.clientsColumnIndex,
        affaireColumnIndex: sheet.affaireColumnIndex,
        stateColumnIndex: sheet.stateColumnIndex,
      },
      columns,
      preamble,
      rows: paged,
      pagination: allRows
        ? { page: 1, pageSize: total, total, pages: 1 }
        : { page, pageSize, total, pages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (error) {
    console.error("Erreur lecture lignes archive:", error);
    return NextResponse.json({ error: "Erreur lors de la récupération des lignes" }, { status: 500 });
  }
}

function safeParseArray<T = string[]>(raw: string): T {
  try {
    const v = JSON.parse(raw);
    return (Array.isArray(v) ? v : []) as T;
  } catch {
    return [] as unknown as T;
  }
}
