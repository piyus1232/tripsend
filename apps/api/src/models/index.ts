export * from "./user.model";
export * from "./trip.model";
export * from "./trip-member.model";
export * from "./trip-invite.model";
export * from "./trip-media.model";
export * from "./collage-project.model";
export * from "./trip-media-favorite.model";
export * from "./notification.model";
export * from "./media-export-job.model";
export * from "./media-export-job-item.model";
export * from "./reel-job.model";
export * from "./reel-job-item.model";
export * from "./expense-group.model";
export * from "./expense-group-member.model";
export * from "./expense.model";
export * from "./expense-split.model";
export * from "./expense-audit-log.model";
export * from "./expense-settlement.model";

import { reelJobItems } from "./reel-job-item.model";
import { reelJobs } from "./reel-job.model";
import { expenseAuditLog } from "./expense-audit-log.model";
import { expenseGroupMembers } from "./expense-group-member.model";
import { expenseGroups } from "./expense-group.model";
import { expenseSettlements } from "./expense-settlement.model";
import { expenseSplits } from "./expense-split.model";
import { expenses } from "./expense.model";
import { mediaExportJobItems } from "./media-export-job-item.model";
import { mediaExportJobs } from "./media-export-job.model";
import { notifications } from "./notification.model";
import { tripInvites } from "./trip-invite.model";
import { tripMediaFavorites } from "./trip-media-favorite.model";
import { tripMedia } from "./trip-media.model";
import { collageProjects } from "./collage-project.model";
import { tripMembers } from "./trip-member.model";
import { trips } from "./trip.model";
import { users } from "./user.model";

export const schema = {
  users,
  trips,
  tripMembers,
  tripInvites,
  tripMedia,
  collageProjects,
  tripMediaFavorites,
  notifications,
  mediaExportJobs,
  mediaExportJobItems,
  reelJobs,
  reelJobItems,
  expenseGroups,
  expenseGroupMembers,
  expenses,
  expenseSplits,
  expenseAuditLog,
  expenseSettlements,
};
