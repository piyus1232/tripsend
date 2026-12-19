import { Elysia } from "elysia";
import { authRoutes } from "./auth.routes";
import { balanceRoutes } from "./balance.routes";
import { collageRoutes } from "./collage.routes";
import { expenseGroupRoutes } from "./expense-group.routes";
import { expenseRoutes } from "./expense.routes";
import { exportRoutes } from "./export.routes";
import { healthRoutes } from "./health.routes";
import { inviteRoutes } from "./invite.routes";
import { mediaRoutes } from "./media.routes";
import { notificationRoutes } from "./notification.routes";
// Remotion reels are paused while the image-collage feature is developed.
// import { reelRoutes } from "./reel.routes";
import { settlementRoutes } from "./settlement.routes";
import { tripRoutes } from "./trip.routes";

export const routes = new Elysia()
  .use(healthRoutes)
  .use(authRoutes)
  .use(tripRoutes)
  .use(inviteRoutes)
  .use(mediaRoutes)
  .use(collageRoutes)
  .use(notificationRoutes)
  .use(exportRoutes)
  // .use(reelRoutes)
  .use(expenseGroupRoutes)
  .use(expenseRoutes)
  .use(balanceRoutes)
  .use(settlementRoutes);
