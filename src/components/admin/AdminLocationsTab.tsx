import React, { useCallback } from 'react';
import { BranchManagementWorkspace } from './branches/BranchManagementWorkspace';
import { useApp } from '../../context/AppContext';

interface Props {
  adminUser?: any;
  isSuperAdmin?: boolean;
  onNavigateModule?: (mod: string) => void;
  detailBranchId?: string | null;
  onOpenBranchDetail?: (branchId: string) => void;
  onBackFromBranchDetail?: () => void;
  showToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}

export const AdminLocationsTab: React.FC<Props> = ({
  adminUser,
  isSuperAdmin,
  onNavigateModule,
  detailBranchId,
  onOpenBranchDetail,
  onBackFromBranchDetail,
  showToast,
}) => {
  const { adminUser: ctxAdminUser, isSuperAdmin: ctxIsSuperAdmin, showToast: ctxShowToast } = useApp();

  const resolvedShowToast = useCallback(
    (message: string, type: 'success' | 'error' | 'info') => {
      if (showToast) {
        showToast(message, type);
        return;
      }
      ctxShowToast(message, type === 'error' ? 'warning' : type);
    },
    [showToast, ctxShowToast]
  );

  return (
    <BranchManagementWorkspace
      adminUser={adminUser ?? ctxAdminUser}
      isSuperAdmin={isSuperAdmin !== undefined ? isSuperAdmin : ctxIsSuperAdmin}
      onNavigateModule={onNavigateModule}
      detailBranchId={detailBranchId}
      onOpenBranchDetail={onOpenBranchDetail}
      onBackFromBranchDetail={onBackFromBranchDetail}
      showToast={resolvedShowToast}
    />
  );
};
