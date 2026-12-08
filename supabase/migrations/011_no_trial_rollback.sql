-- Rollback cho 011_no_trial.sql: gỡ 2 hàm Không trial.
-- Cột skipped, skip_reason được GIỮ LẠI; các dự án đã chọn Không trial vẫn coi bước 5–6 là đã xong.
begin;
drop function if exists public.fn_unskip_trial(bigint);
drop function if exists public.fn_skip_trial(bigint, text);
commit;
