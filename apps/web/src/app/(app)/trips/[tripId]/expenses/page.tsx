import { ExpenseDashboard } from "@/components/expenses/expense-dashboard";

export const instant = false;

export default async function TripExpensesPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  return <ExpenseDashboard tripId={tripId} />;
}
