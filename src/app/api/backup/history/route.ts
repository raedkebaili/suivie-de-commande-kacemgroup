import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { backupHistory, activityLogs } from "@/db/schema";
import { desc, sql, eq, and, inArray } from "drizzle-orm";
import { getUserFromHeaders } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * GET /api/backup/history
 * Récupère l'historique des sauvegardes (SANS le contenu JSON volumineux)
 */
export async function GET(request: NextRequest) {
  const user = await getUserFromHeaders(request);
  if (!user) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  if (user.role !== "superadmin") {
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }

  try {
    const url = new URL(request.url);
    const requestedLimit = Number.parseInt(url.searchParams.get("limit") || "50", 10);
    const limitParam = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 50;
    const requestedOffset = Number.parseInt(url.searchParams.get("offset") || "0", 10);
    const offset = Number.isSafeInteger(requestedOffset) ? Math.max(0, requestedOffset) : 0;
    const type = url.searchParams.get("type"); // "manual", "automatic", ou null pour tous

    // Sélection explicite SANS backupData (économie de bande passante)
    const rows = await db.select({
      id: backupHistory.id,
      filename: backupHistory.filename,
      filepath: backupHistory.filepath,
      filesize: backupHistory.filesize,
      totalRecords: backupHistory.totalRecords,
      type: backupHistory.type,
      status: backupHistory.status,
      errorMessage: backupHistory.errorMessage,
      // Calculé dans PostgreSQL : ne JAMAIS transférer les JSON pour ce booléen.
      hasData: sql<boolean>`(coalesce(octet_length(${backupHistory.backupData}), 0) > 0 or ${backupHistory.filepath} like 'gdrive-backup:%')`,
      protected: sql<boolean>`coalesce(${backupHistory.id} = (select latest.id from ${backupHistory} as latest where latest.status = 'success' and (coalesce(octet_length(latest.backup_data),0) > 0 or latest.filepath like 'gdrive-backup:%') order by latest.created_at desc, latest.id desc limit 1), false)`,
      createdAt: backupHistory.createdAt,
      createdById: backupHistory.createdById,
      createdByName: backupHistory.createdByName,
    })
      .from(backupHistory)
      .orderBy(desc(backupHistory.createdAt), desc(backupHistory.id))
      .limit(limitParam).offset(offset);

    // Filtrer par type si spécifié, et transformer hasData en booléen
    const history = rows
      .filter(r => !type || r.type === type)
      .map(r => ({
        ...r,
        hasData: r.hasData,
      }));

    // Statistiques
    const stats = {
      total: rows.length,
      automatic: rows.filter(h => h.type === "automatic").length,
      manual: rows.filter(h => h.type === "manual").length,
      success: rows.filter(h => h.status === "success").length,
      error: rows.filter(h => h.status === "error").length,
    };

    return NextResponse.json({ history, stats, hasMore: rows.length === limitParam }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Erreur récupération historique:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}


/** Suppression explicite de copies, jamais des données métier. */
export async function DELETE(request: NextRequest) {
  const user = await getUserFromHeaders(request);
  if (!user) return NextResponse.json({error:"Non authentifié"},{status:401});
  if (user.role !== "superadmin") return NextResponse.json({error:"Accès refusé"},{status:403});
  const body = await request.json().catch(() => null);
  if (!Array.isArray(body?.ids) || !body.ids.length || body.ids.length > 100 ||
    body.ids.some((id:unknown) => typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) || body.confirmation !== "SUPPRIMER") {
    return NextResponse.json({error:"Sélection invalide (1 à 100 identifiants) ou confirmation absente"},{status:400});
  }
  const ids = [...new Set<number>(body.ids)];
  try {
    const result = await db.transaction(async tx => {
      // Même verrou que le service automatique : pas de course avec sa purge.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(746201, 1)`);
      const [latest] = await tx.select({id:backupHistory.id}).from(backupHistory)
        .where(and(eq(backupHistory.status,"success"),sql`(coalesce(octet_length(${backupHistory.backupData}),0) > 0 or ${backupHistory.filepath} like 'gdrive-backup:%')`))
        .orderBy(desc(backupHistory.createdAt),desc(backupHistory.id)).limit(1);
      if (latest && ids.includes(latest.id)) return {conflict:"La dernière sauvegarde récupérable est protégée. Désélectionnez-la."};
      const selected = await tx.select({id:backupHistory.id,status:backupHistory.status}).from(backupHistory).where(inArray(backupHistory.id,ids)).for("update");
      if (selected.some(row=>row.status === "pending")) return {conflict:"Une sauvegarde sélectionnée est en cours. Réessayez plus tard."};
      const removed = await tx.delete(backupHistory).where(inArray(backupHistory.id,ids)).returning({id:backupHistory.id});
      if (removed.length) await tx.insert(activityLogs).values({userId:user.id,username:user.username,action:"DELETE_BACKUPS",details:JSON.stringify({ids:removed.map(row=>row.id)})});
      return {deleted:removed.length};
    });
    if ("conflict" in result) return NextResponse.json({error:result.conflict},{status:409});
    return NextResponse.json(result,{headers:{"Cache-Control":"private, no-store"}});
  } catch (error) {
    console.error("[Backup] Suppression impossible",error);
    return NextResponse.json({error:"Suppression impossible. Aucune suppression partielle n’a été validée."},{status:500});
  }
}
