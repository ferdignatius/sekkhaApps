import { Router } from "express"
import { requireAuth, requireRole } from "../../middleware/auth"
import { peopleControllers } from "./controllers"

export const peopleRouter: Router = Router()

// 1. List & fuzzy similar-name lookup (organizer, admin only — registered before /:id)
peopleRouter.get("/", requireAuth, requireRole("organizer", "admin"), peopleControllers.getMembers)
peopleRouter.get("/members", requireAuth, requireRole("organizer", "admin"), peopleControllers.getMembers)
peopleRouter.get("/similar", requireAuth, requireRole("organizer", "admin"), peopleControllers.findSimilarMembers)
peopleRouter.get("/members/similar", requireAuth, requireRole("organizer", "admin"), peopleControllers.findSimilarMembers)

// 2. Member detail (organizer, admin only)
peopleRouter.get(
  ["/:id/service-roles", "/members/:id/service-roles"],
  requireAuth,
  requireRole("organizer", "admin"),
  peopleControllers.getMemberServiceRoles
)
peopleRouter.get(
  ["/:id/point-transactions", "/members/:id/point-transactions"],
  requireAuth,
  requireRole("organizer", "admin"),
  peopleControllers.getMemberPointTransactions
)
peopleRouter.get("/:id", requireAuth, requireRole("organizer", "admin"), peopleControllers.getMemberDetail)
peopleRouter.get("/members/:id", requireAuth, requireRole("organizer", "admin"), peopleControllers.getMemberDetail)

// 3. Add new member / Pre-provisioning (organizer, admin)
peopleRouter.post("/", requireAuth, requireRole("organizer", "admin"), peopleControllers.createMember)
peopleRouter.post("/members", requireAuth, requireRole("organizer", "admin"), peopleControllers.createMember)

// 4. Update member (admin only — organizers are read-only for existing accounts except unclaimed temp password reset)
peopleRouter.put("/:id", requireAuth, requireRole("admin"), peopleControllers.updateMember)
peopleRouter.put("/members/:id", requireAuth, requireRole("admin"), peopleControllers.updateMember)

// 5. Delete member (admin only)
peopleRouter.delete("/:id", requireAuth, requireRole("admin"), peopleControllers.deleteMember)
peopleRouter.delete("/members/:id", requireAuth, requireRole("admin"), peopleControllers.deleteMember)

// 6. Reset temporary password (organizer, admin; only for unclaimed accounts)
peopleRouter.post("/:id/reset-temporary-password", requireAuth, requireRole("organizer", "admin"), peopleControllers.resetTemporaryPassword)
peopleRouter.post("/members/:id/reset-temporary-password", requireAuth, requireRole("organizer", "admin"), peopleControllers.resetTemporaryPassword)
peopleRouter.post("/members/:id/reset-password", requireAuth, requireRole("organizer", "admin"), peopleControllers.resetTemporaryPassword)
