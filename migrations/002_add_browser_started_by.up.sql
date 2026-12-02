-- Migration: 002_add_browser_started_by
-- Description: Add started_by column to browser_containers table

ALTER TABLE browser_containers
ADD COLUMN IF NOT EXISTS started_by UUID REFERENCES users(id);
