-- ============================================================================
-- Migration: University-Style Admin-Provisioned Member Portal & Complete 21-Field Profile
-- ============================================================================

-- 1. Add configurable Member ID prefix per Sunday School (tenant)
ALTER TABLE `tenants`
  ADD COLUMN `id_prefix` VARCHAR(16) NULL AFTER `name`;

-- Set AMDE as the official prefix for Amde Haymanot Sunday School
UPDATE `tenants`
  SET `id_prefix` = 'AMDE'
  WHERE LOWER(`name`) LIKE '%amde%' OR `name` LIKE '%ዓምደ%';

-- 2. Add unique Member ID to users table for Member ID + Password login
ALTER TABLE `users`
  ADD COLUMN `member_id` VARCHAR(64) NULL UNIQUE AFTER `id`;

-- 2. Add complete official Sunday School member registration fields to profiles table
ALTER TABLE `profiles`
  ADD COLUMN `title_maereg` VARCHAR(100) NULL AFTER `user_id`,
  ADD COLUMN `nationality` VARCHAR(100) NULL AFTER `gender`,
  ADD COLUMN `membership_type` VARCHAR(100) NULL AFTER `nationality`,
  ADD COLUMN `phone_number_2` VARCHAR(50) NULL AFTER `phone_number`,
  ADD COLUMN `residential_address` VARCHAR(255) NULL AFTER `phone_number_2`,
  ADD COLUMN `address_ketema` VARCHAR(120) NULL AFTER `residential_address`,
  ADD COLUMN `address_sefer` VARCHAR(120) NULL AFTER `address_ketema`,
  ADD COLUMN `address_yebet_kutir` VARCHAR(60) NULL AFTER `address_sefer`,
  ADD COLUMN `telegram_username` VARCHAR(100) NULL AFTER `address_yebet_kutir`,
  ADD COLUMN `tiwlid` VARCHAR(150) NULL AFTER `telegram_username`,
  ADD COLUMN `confession_father_phone` VARCHAR(50) NULL AFTER `confession_father_name`,
  ADD COLUMN `confession_father_debir` VARCHAR(255) NULL AFTER `confession_father_phone`,
  ADD COLUMN `spiritual_education_level` VARCHAR(255) NULL AFTER `academic_level`,
  ADD COLUMN `abinet_education` VARCHAR(255) NULL AFTER `spiritual_education_level`,
  ADD COLUMN `sunday_school_start_year` VARCHAR(50) NULL AFTER `abinet_education`,
  ADD COLUMN `sub_department` VARCHAR(255) NULL AFTER `kifil`,
  ADD COLUMN `desired_service_department` VARCHAR(255) NULL AFTER `sub_department`,
  ADD COLUMN `future_goal` TEXT NULL AFTER `desired_service_department`,
  ADD COLUMN `talent` TEXT NULL AFTER `future_goal`,
  ADD COLUMN `emergency_contact_name` VARCHAR(255) NULL AFTER `parent_phone_number`,
  ADD COLUMN `emergency_contact_phone` VARCHAR(50) NULL AFTER `emergency_contact_name`,
  ADD COLUMN `emergency_contact_relation` VARCHAR(100) NULL AFTER `emergency_contact_phone`;
