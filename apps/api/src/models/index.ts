export * from "./user.model";
export * from "./trip.model";
export * from "./trip-member.model";
export * from "./trip-invite.model";

import { tripInvites } from "./trip-invite.model";
import { tripMembers } from "./trip-member.model";
import { trips } from "./trip.model";
import { users } from "./user.model";

export const schema = {
  users,
  trips,
  tripMembers,
  tripInvites,
};
