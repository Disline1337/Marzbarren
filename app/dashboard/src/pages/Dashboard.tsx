import { ClientRoutingDialog } from "components/ClientRoutingDialog";
import { CoreSettingsModal } from "components/CoreSettingsModal";
import { DeleteUserModal } from "components/DeleteUserModal";
import { Filters } from "components/Filters";
import { Footer } from "components/Footer";
import { Header } from "components/Header";
import { HostsDialog } from "components/HostsDialog";
import { NodesDialog } from "components/NodesModal";
import { NodesUsage } from "components/NodesUsage";
import { PanelSettingsDialog } from "components/PanelSettingsDialog";
import { QRCodeDialog } from "components/QRCodeDialog";
import { ResetAllUsageModal } from "components/ResetAllUsageModal";
import { ResetUserUsageModal } from "components/ResetUserUsageModal";
import { RevokeSubscriptionModal } from "components/RevokeSubscriptionModal";
import { UserDialog } from "components/UserDialog";
import { UsersTable } from "components/UsersTable";
import { fetchInbounds, useDashboard } from "contexts/DashboardContext";
import { FC, useEffect } from "react";
import { Statistics } from "../components/Statistics";

export const Dashboard: FC = () => {
  useEffect(() => {
    useDashboard.getState().refetchUsers();
    fetchInbounds();
  }, []);
  return (
    <div className="relative flex min-h-screen flex-col justify-between">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[340px] bg-[radial-gradient(ellipse_at_top,hsl(var(--primary)/0.08),transparent_70%)] dark:bg-[radial-gradient(ellipse_at_top,hsl(var(--primary)/0.12),transparent_70%)]"
      />
      <div className="mx-auto w-full max-w-[1380px] flex-1 px-4 pb-6 pt-5 sm:px-6 lg:px-8">
        <Header />
        <Statistics className="mt-6" />
        <Filters className="mt-5" />
        <UsersTable />
        <UserDialog />
        <DeleteUserModal />
        <QRCodeDialog />
        <HostsDialog />
        <ResetUserUsageModal />
        <RevokeSubscriptionModal />
        <NodesDialog />
        <NodesUsage />
        <ResetAllUsageModal />
        <CoreSettingsModal />
        <ClientRoutingDialog />
        <PanelSettingsDialog />
      </div>
      <div className="mx-auto w-full max-w-[1380px] px-4 pb-6 sm:px-6 lg:px-8">
        <Footer />
      </div>
    </div>
  );
};

export default Dashboard;
