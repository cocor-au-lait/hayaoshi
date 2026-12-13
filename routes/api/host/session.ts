import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { isAllowedHost } from "../../../src/lib/host-authorization";

export const GET = defineHandler(async (context) => {
  const user = requireAuth(context);
  if (!(await isAllowedHost(user.id))) {
    return context.json({ allowed: false }, 403);
  }
  return context.json({ allowed: true });
});
