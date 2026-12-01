// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import DashboardView from '../DashboardView';
import type { DashboardStats, User } from '@/lib/types';
vi.mock('@/lib/api',()=>({apiFetch:vi.fn()}));
vi.mock('@/lib/color-context',()=>({useColors:()=>({getColor:()=> '#334455'})}));
import { apiFetch } from '@/lib/api';
afterEach(()=>cleanup());
it('shows actionable quantities and removes the delay analytics section',async()=>{
 const stats:DashboardStats={totalOrders:8,totalClients:3,totalAgencies:2,statusDistribution:{},productionStatusDistribution:{EN_INSTANCE:3,EN_PRODUCTION:3,LIVREE:2,ANNULEE:0},commercialStatusDistribution:{SUR_STOCK:0,BON_COMMANDE:0,PREVISION:0},priorityDistribution:{},agencyOrders:[],monthlyOrders:[],quantities:{totalOrdered:100,totalProduced:60,totalDelivered:40,totalRemaining:60},workload:{toProduce:40,readyToShip:20,toDeliver:60}};
 // Empty chart distributions avoid layout dependence in jsdom.
 stats.productionStatusDistribution={EN_INSTANCE:0,EN_PRODUCTION:0,LIVREE:0,ANNULEE:0};
 vi.mocked(apiFetch).mockResolvedValue(stats);
 render(<DashboardView user={{id:1,role:'superadmin'} as User}/>);
 expect(await screen.findByText('Pilotage des commandes')).toBeTruthy();
 expect(screen.getByText('À traiter maintenant')).toBeTruthy();
 expect(screen.getByText('Produit non livré (plafonné au besoin)')).toBeTruthy();
 expect(screen.queryByText(/Délais et taux de retard/)).toBeNull();
 expect(apiFetch).toHaveBeenCalledTimes(1);expect(apiFetch).toHaveBeenCalledWith('/api/dashboard');
});
