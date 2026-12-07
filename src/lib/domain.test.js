import test from "node:test";
import assert from "node:assert/strict";
import { canInviteRole, canManageStaff } from "./domain.js";

test("staff invitations follow the configured role hierarchy", () => {
  assert.equal(canInviteRole("ceo", "hod"), true);
  assert.equal(canInviteRole("manager", "teacher"), true);
  assert.equal(canInviteRole("admin", "hod"), true);
  assert.equal(canInviteRole("hod", "teacher"), true);
  assert.equal(canInviteRole("teacher", "teacher"), false);
  assert.equal(canInviteRole("admin", "manager"), false);
});

test("staff management enforces target-role and HOD department scope", () => {
  assert.equal(canManageStaff("ceo", "manager"), true);
  assert.equal(canManageStaff("ceo", "hod"), true);
  assert.equal(canManageStaff("manager", "teacher"), true);
  assert.equal(canManageStaff("admin", "hod"), true);
  assert.equal(canManageStaff("hod", "teacher", "dept-a", "dept-a"), true);
  assert.equal(canManageStaff("hod", "teacher", "dept-a", "dept-b"), false);
  assert.equal(canManageStaff("teacher", "student"), false);
  assert.equal(canManageStaff("admin", "manager"), false);
});
