import React from 'react';
import { InboundReceipt } from '../../types';
import { StockIntakeWorkspace } from '../stock-intake/StockIntakeWorkspace';

export interface SmartReceivingWorkspaceProps {
  initialBranchId?: string;
  onExit?: () => void;
  onSuccess?: (receipt: InboundReceipt) => void;
}

export const SmartReceivingWorkspace: React.FC<SmartReceivingWorkspaceProps> = ({
  initialBranchId,
  onExit,
  onSuccess,
}) => {
  return <StockIntakeWorkspace initialBranchId={initialBranchId} onExit={onExit} onSuccess={onSuccess} />;
};
