import os
import sys
import django
import openpyxl

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'jsa_backend.settings')
django.setup()

from exhibitors.models import Exhibitor


DEFAULT_EXCEL_PATH = '/Users/vanshhsoni/Downloads/exhibitors_2026-11-21_FINAL_with_stall_numbers (3).xlsx'


def clean_str(val):
    if val is None:
        return ''
    s = str(val).strip()
    return '' if s == '—' else s


def clean_int(val, default=0):
    if val is None or str(val).strip() in ('', '—'):
        return default
    try:
        return int(float(val))
    except (ValueError, TypeError):
        return default


def import_excel(file_path=DEFAULT_EXCEL_PATH):
    wb = openpyxl.load_workbook(file_path, read_only=True)
    ws = wb.active
    rows = list(ws.iter_rows(values_only=True))
    if not rows:
        print('No rows found.')
        return

    created_count = 0
    updated_count = 0
    skipped_count = 0

    for idx, row in enumerate(rows[1:], start=2):
        if not any(row):
            continue
        gstin = clean_str(row[12]).upper()
        if not gstin:
            print(f'Row {idx}: skipped (missing GSTIN)')
            skipped_count += 1
            continue

        reg_no = clean_str(row[1])
        defaults = {
            'serial_no': clean_int(row[0], None),
            'reg_no': reg_no,
            'name': clean_str(row[2]) or 'Unknown',
            'mobile': clean_str(row[3]),
            'email': clean_str(row[4]),
            'company_name': clean_str(row[5]) or 'Unknown',
            'stall_size': clean_int(row[6], 9),
            'stall_no': clean_str(row[7]),
            'company_barcode': clean_str(row[8]),
            'category': clean_str(row[9]) or 'Exhibitor',
            'company_email': clean_str(row[10]),
            'company_contact': clean_str(row[11]),
            'company_city': clean_str(row[13]),
            'company_state': clean_str(row[14]),
            'company_country': clean_str(row[15]) or 'India',
            'coordinator_mobile': clean_str(row[16]),
            'contact_person': clean_str(row[17]),
            'status': clean_str(row[18]) or 'approved',
            'section': clean_str(row[19]),
            'location': clean_str(row[20]),
            'owner_limits': clean_int(row[21], 3),
            'owner_count': clean_int(row[22], 1),
            'is_existing_imported': True,
            'payment_status': 'paid',
        }

        obj, created = Exhibitor.objects.update_or_create(
            company_gstin=gstin,
            defaults=defaults,
        )
        if created:
            created_count += 1
        else:
            updated_count += 1

    print(f'Import complete: {created_count} created, {updated_count} updated, {skipped_count} skipped.')


if __name__ == '__main__':
    path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_EXCEL_PATH
    import_excel(path)
