-- =====================================================================
-- 011_no_trial.sql — "Không trial": từ bước 4 chuyển thẳng sang bước 7 Gửi mẫu
-- Chạy SAU 010. Rollback: 011_no_trial_rollback.sql
--
-- 1) project_tasks thêm skipped (ô bỏ qua) và skip_reason (lý do / nguồn mẫu, ghi ở ô 6).
-- 2) fn_skip_trial(project, reason): R&D (hoặc Owner thao tác vai trò R&D), khi dự án đang ở bước 4,
--    quyết định khả thi = "có", ô 6 chưa xác nhận → ghi ô 6–11 là "xong · bỏ qua" trong MỘT câu lệnh,
--    nên trigger thông báo chỉ thấy bước hiện tại = 7 và gửi card "Đến lượt" cho Kinh doanh
--    (Kế hoạch không nhận card nào).
-- 3) fn_unskip_trial(project): bỏ "Không trial" (đánh dấu xóa các dòng bỏ qua) khi bước 7 trở đi
--    chưa có ô nào xác nhận. Dự án quay lại ô 6 như cũ.
-- Không xóa cứng dữ liệu; mọi thay đổi đi qua audit_log.
-- =====================================================================
begin;

alter table public.project_tasks
  add column if not exists skipped     boolean not null default false,
  add column if not exists skip_reason text;

create or replace function public.fn_skip_trial(p_project_id bigint, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me bigint := public.fn_require_member();
  v_round smallint;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if public.fn_me_dept() <> 'RD' then
    raise exception 'Chỉ R&D được chọn Không trial' using errcode = '42501';
  end if;
  if v_reason is null then raise exception 'Cần nhập lý do / nguồn mẫu'; end if;
  v_round := public.fn_lock_active_project(p_project_id);
  if public.fn_current_block(p_project_id) is distinct from 4 then
    raise exception 'Chỉ chọn Không trial khi dự án đang ở bước 4';
  end if;
  if coalesce(public.fn_gate_result(p_project_id, 'feas', v_round), '') <> 'yes' then
    raise exception 'Cần quyết định Khả thi trước khi chọn Không trial';
  end if;
  if exists (select 1 from public.project_tasks pt
              where pt.project_id = p_project_id and pt.round = v_round and pt.is_deleted = false
                and pt.task_no between 6 and 11 and pt.status = 'done') then
    raise exception 'Đã có ô từ 6 đến 11 được xác nhận, không chọn Không trial được';
  end if;

  perform public.fn_note('Không trial – chuyển thẳng sang bước 7 Gửi mẫu. Lý do: ' || v_reason);
  -- Nháp cũ (nếu có) của ô 6–11 được đánh dấu xóa để nhường chỗ dòng "bỏ qua"
  update public.project_tasks set is_deleted = true, deleted_at = now(), deleted_by = v_me
   where project_id = p_project_id and round = v_round and is_deleted = false and task_no between 6 and 11;
  insert into public.project_tasks(project_id, task_no, round, status, started_at, started_by, done_at, done_by, skipped, skip_reason)
  select p_project_id, td.task_no, v_round, 'done', now(), v_me, now(), v_me, true,
         case when td.task_no = 6 then v_reason end
    from public.task_defs td
   where td.is_deleted = false and td.task_no between 6 and 11
   order by td.task_no;
end $$;

create or replace function public.fn_unskip_trial(p_project_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare v_me bigint := public.fn_require_member(); v_round smallint;
begin
  if public.fn_me_dept() <> 'RD' then
    raise exception 'Chỉ R&D được bỏ Không trial' using errcode = '42501';
  end if;
  v_round := public.fn_lock_active_project(p_project_id);
  if not exists (select 1 from public.project_tasks pt
                  where pt.project_id = p_project_id and pt.round = v_round and pt.is_deleted = false
                    and pt.task_no = 6 and pt.skipped) then
    raise exception 'Dự án không ở trạng thái Không trial';
  end if;
  if exists (select 1 from public.project_tasks pt join public.task_defs d on d.task_no = pt.task_no
              where pt.project_id = p_project_id and pt.round = v_round and pt.status = 'done'
                and pt.is_deleted = false and d.block_no >= 7)
     or exists (select 1 from public.project_gates g
              where g.project_id = p_project_id and g.round = v_round and g.gate = 'pass' and g.is_deleted = false) then
    raise exception 'Bước 7 đã có ô xác nhận, không bỏ Không trial được';
  end if;
  perform public.fn_note('Bỏ Không trial – quay lại ô 6 Gửi yêu cầu trial');
  update public.project_tasks set is_deleted = true, deleted_at = now(), deleted_by = v_me
   where project_id = p_project_id and round = v_round and is_deleted = false and skipped;
end $$;

revoke execute on function public.fn_skip_trial(bigint, text), public.fn_unskip_trial(bigint) from public, anon;
grant execute on function public.fn_skip_trial(bigint, text), public.fn_unskip_trial(bigint) to authenticated;

commit;
