export type DashboardErrorState = {
  title: string;
  message: string;
};

let pendingDashboardError: DashboardErrorState | null = null;

export function setPendingDashboardError(error: DashboardErrorState) {
  pendingDashboardError = error;
}

export function consumePendingDashboardError() {
  const nextError = pendingDashboardError;
  pendingDashboardError = null;
  return nextError;
}
