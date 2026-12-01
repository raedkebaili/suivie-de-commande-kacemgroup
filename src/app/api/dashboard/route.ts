export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { orders, clients, agencies, orderItems } from "@/db/schema";
import { eq, count, sql, inArray, and, ne, desc } from "drizzle-orm";
import { getUserFromHeaders } from "@/lib/auth";
import { agencyScopeForUser } from "@/lib/agency-access";

export async function GET(request: NextRequest) {
  const user = await getUserFromHeaders(request);
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const agencyScope = agencyScopeForUser(user);
  const orderScope = agencyScope ? inArray(orders.agencyId, agencyScope) : undefined;

  const visibleClientIds = agencyScope
    ? db.select({ clientId: orders.clientId }).from(orders).where(orderScope)
    : undefined;
  const totalOrders = await db.select({ count: count() }).from(orders).where(orderScope);
  const totalClients = await db.select({ count: count() }).from(clients)
    .where(visibleClientIds ? inArray(clients.id, visibleClientIds) : undefined);
  const totalAgencies = await db.select({ count: count() }).from(agencies)
    .where(agencyScope ? inArray(agencies.id, agencyScope) : undefined);

  // Production pipeline state: EN_INSTANCE / EN_PRODUCTION / LIVREE / ANNULEE
  // This is the REAL lifecycle status of an order (orders.productionStatus),
  // NOT orders.status (which only ever holds SUR_STOCK / BON_COMMANDE / PREVISION).
  const psd = await db.select({ productionStatus: orders.productionStatus, count: count() })
    .from(orders).where(orderScope).groupBy(orders.productionStatus);

  // Commercial state at order creation: SUR_STOCK / BON_COMMANDE / PREVISION
  const csd = await db.select({ status: orders.status, count: count() })
    .from(orders).where(orderScope).groupBy(orders.status);

  const pd = await db.select({ priority: orders.priority, count: count() }).from(orders).where(orderScope).groupBy(orders.priority);
  const ao = await db.select({ agencyName: agencies.name, count: count() }).from(orders).leftJoin(agencies, eq(orders.agencyId, agencies.id)).where(orderScope).groupBy(agencies.name);

  const monthExpr = sql<string>`to_char(${orders.createdAt}, 'YYYY-MM')`;
  const mo = await db.select({ month: monthExpr.as("month"), count: count() }).from(orders).where(orderScope).groupBy(monthExpr).orderBy(desc(monthExpr)).limit(6);

  // Global quantities across all order items: ordered / produced / delivered / remaining
  const [qty] = await db.select({
    totalOrdered: sql<number>`coalesce(sum(${orderItems.quantity}), 0)`,
    totalProduced: sql<number>`coalesce(sum(${orderItems.producedQty}), 0)`,
    totalDelivered: sql<number>`coalesce(sum(${orderItems.deliveredQty}), 0)`,
  }).from(orderItems).innerJoin(orders, eq(orderItems.orderId, orders.id)).where(orderScope);

  // Calcul par ligne : une surproduction ne compense pas un autre article.
  // Charge opérationnelle hors commandes annulées, dans le périmètre autorisé.
  const [workload] = await db.select({
    toProduce: sql<number>`coalesce(sum(greatest(0, ${orderItems.quantity} - ${orderItems.producedQty})), 0)`,
    readyToShip: sql<number>`coalesce(sum(greatest(0, least(${orderItems.quantity}, ${orderItems.producedQty}) - ${orderItems.deliveredQty})), 0)`,
    toDeliver: sql<number>`coalesce(sum(greatest(0, ${orderItems.quantity} - ${orderItems.deliveredQty})), 0)`,
  }).from(orderItems).innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(and(orderScope, ne(orders.productionStatus, "ANNULEE")));

  const totalOrdered = Number(qty?.totalOrdered || 0);
  const totalProduced = Number(qty?.totalProduced || 0);
  const totalDelivered = Number(qty?.totalDelivered || 0);

  const productionStatusDistribution = {
    EN_INSTANCE: psd.find(s => s.productionStatus === "EN_INSTANCE")?.count || 0,
    EN_PRODUCTION: psd.find(s => s.productionStatus === "EN_PRODUCTION")?.count || 0,
    LIVREE: psd.find(s => s.productionStatus === "LIVREE")?.count || 0,
    ANNULEE: psd.find(s => s.productionStatus === "ANNULEE")?.count || 0,
  };

  const commercialStatusDistribution = {
    SUR_STOCK: csd.find(s => s.status === "SUR_STOCK")?.count || 0,
    BON_COMMANDE: csd.find(s => s.status === "BON_COMMANDE")?.count || 0,
    PREVISION: csd.find(s => s.status === "PREVISION")?.count || 0,
  };

  return NextResponse.json({
    totalOrders: totalOrders[0]?.count || 0,
    totalClients: totalClients[0]?.count || 0,
    totalAgencies: totalAgencies[0]?.count || 0,
    // Kept for backward compatibility with older clients; mirrors productionStatusDistribution.
    statusDistribution: productionStatusDistribution,
    productionStatusDistribution,
    commercialStatusDistribution,
    priorityDistribution: pd.reduce((acc, p) => ({ ...acc, [p.priority]: p.count }), {} as Record<string, number>),
    agencyOrders: ao.filter(a => a.agencyName),
    monthlyOrders: mo.reverse(),
    workload: { toProduce: Number(workload?.toProduce || 0), readyToShip: Number(workload?.readyToShip || 0), toDeliver: Number(workload?.toDeliver || 0) },
    quantities: {
      totalOrdered,
      totalProduced,
      totalDelivered,
      totalRemaining: Math.max(0, totalOrdered - totalDelivered),
    },
  });
}
