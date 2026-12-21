import pyodbc
pyodbc.pooling = False
import psycopg2
from psycopg2.extras import execute_values
import time
import os
import shutil
import socket
import threading
import urllib.request
import urllib.parse
import json
import tempfile
import uuid
import subprocess
import sys

# --- CONFIGURATION ---
# Network path to the live backend database on the server
# Using mapped drive letter Z: (more reliable with Access ODBC driver under Administrator)
# To map: run this in Admin terminal: net use Z: \\192.168.12.250\Agenda_Vendita
BACKEND_NETWORK_PATH = r"Z:\Gestione VN2_be.accdb"
BACKEND_NETWORK_UNC  = r"\\192.168.12.250\Agenda_Vendita\Gestione VN2_be.accdb"

# Local fallback path to the backend database (for development or local testing)
BACKEND_LOCAL_PATH   = r"C:\Users\Public\Documents\Agenda Vendita\Gestione VN2_be.accdb"

# PostgreSQL credentials
PG_HOST = "127.0.0.1" 
PG_PORT = "5432"
PG_DATABASE = "postgres"
PG_USER = "postgres"
PG_PASSWORD = "postgres"

PG_CONN_STR = f"host={PG_HOST} port={PG_PORT} dbname={PG_DATABASE} user={PG_USER} password={PG_PASSWORD}"

def check_network_host(host, port=445, timeout=1.0):
    """Performs a quick socket connection check to prevent network hang/blocking."""
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except Exception:
        return False



def parse_date_val(val):
    if not val:
        return None
    from datetime import datetime, date
    if isinstance(val, datetime):
        return val
    if isinstance(val, date):
        return datetime(val.year, val.month, val.day)
    
    s_val = str(val).strip()
    if not s_val or s_val.lower() in ('none', 'null'):
        return None
        
    formats = [
        '%d/%m/%Y',
        '%d/%m/%y',
        '%Y-%m-%d',
        '%Y/%m/%d',
        '%d-%m-%Y',
        '%d-%m-%y',
        '%d.%m.%Y',
        '%d.%m.%y',
        '%Y-%m-%d %H:%M:%S',
        '%d/%m/%Y %H:%M:%S',
        '%d/%m/%Y %H:%M',
        '%Y-%m-%dT%H:%M:%S',
    ]
    for fmt in formats:
        try:
            return datetime.strptime(s_val, fmt)
        except ValueError:
            continue
            
    try:
        s_clean = s_val.split('.')[0].replace('T', ' ')
        for fmt in ('%Y-%m-%d %H:%M:%S', '%Y-%m-%d'):
            try:
                return datetime.strptime(s_clean, fmt)
            except ValueError:
                continue
    except Exception:
        pass
        
    return None

def copy_locked_file(src_path, dst_path):
    """Copies a file on Windows using Win32 API shared read flags, even if open and locked exclusively by MS Access."""
    import ctypes
    from ctypes import wintypes
    try:
        kernel32 = ctypes.windll.kernel32
        GENERIC_READ = 0x80000000
        FILE_SHARE_READ = 0x00000001
        FILE_SHARE_WRITE = 0x00000002
        FILE_SHARE_DELETE = 0x00000004
        OPEN_EXISTING = 3
        FILE_ATTRIBUTE_NORMAL = 0x80

        kernel32.CreateFileW.restype = wintypes.HANDLE
        kernel32.CreateFileW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, wintypes.LPVOID, wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE]
        kernel32.ReadFile.argtypes = [wintypes.HANDLE, wintypes.LPVOID, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD), wintypes.LPVOID]
        kernel32.CloseHandle.argtypes = [wintypes.HANDLE]

        handle = kernel32.CreateFileW(
            src_path,
            GENERIC_READ,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            None,
            OPEN_EXISTING,
            FILE_ATTRIBUTE_NORMAL,
            None
        )
        INVALID_HANDLE_VALUE = wintypes.HANDLE(-1).value
        if handle == INVALID_HANDLE_VALUE or handle == 0:
            shutil.copy2(src_path, dst_path)
            return True

        with open(dst_path, 'wb') as dst:
            buf_size = 64 * 1024
            buf = ctypes.create_string_buffer(buf_size)
            bytes_read = wintypes.DWORD()
            while True:
                res = kernel32.ReadFile(handle, buf, buf_size, ctypes.byref(bytes_read), None)
                if not res or bytes_read.value == 0:
                    break
                dst.write(buf.raw[:bytes_read.value])
        kernel32.CloseHandle(handle)
        time.sleep(0.2)
        return True
    except Exception as e:
        print(f"[Sync] copy_locked_file error: {e}")
        try:
            shutil.copy2(src_path, dst_path)
            return True
        except Exception as e2:
            print(f"[Sync] shutil.copy2 fallback error: {e2}")
            return False

def fetch_access_data(db_path, skip_copy=False):
    """Reads data from the specified MS Access database file, copying locally if local, or connecting directly if UNC network path."""
    temp_path = os.path.abspath("temp_sync.accdb")
    is_temp = False
    conn_path = db_path
    
    if skip_copy:
        conn_path = db_path
        is_temp = False
    elif copy_locked_file(db_path, temp_path):
        conn_path = temp_path
        is_temp = True
    else:
        print(f"Warning: Could not copy Access DB ({db_path}) to temp file. Connecting directly...")
        conn_path = db_path
        
    conn = None
    cursor = None
    try:
        conn_str = f"DRIVER={{Microsoft Access Driver (*.mdb, *.accdb)}};DBQ={conn_path};ReadOnly=1;"
        conn = pyodbc.connect(conn_str, autocommit=True)
        cursor = conn.cursor()
        
        # Primary Live Source: query [Database] directly (real-time appointments table/query updated by BDC/Boss)
        data = []
        used_live_database = False
        try:
            from datetime import datetime as _dt, timedelta as _td
            cutoff_dt = (_dt.now() - _td(days=2)).strftime('%Y-%m-%d')
            live_query = f"""
                SELECT Indice, Cliente, Venditore, AppuntVendita, FasciaOrariaVendita, Sede, NoteAppuntBDC, BDCAnnulAppunt, TipoAppuntVendita
                FROM [Database]
                WHERE Indice IS NOT NULL
                  AND AppuntVendita IS NOT NULL
                  AND AppuntVendita >= #{cutoff_dt}#
                  AND (TipoAppuntVendita IS NULL OR (TipoAppuntVendita NOT LIKE '%master%' AND TipoAppuntVendita NOT LIKE '%ester%'));
            """
            cursor.execute(live_query)
            rows = cursor.fetchall()
            used_live_database = True
            print(f"[Sync] Queried live [Database] appointments directly ({len(rows)} rows).", flush=True)

            for row in rows:
                interno_raw = str(row[0]).strip() if row[0] is not None else "NO_INDEX"
                cliente = str(row[1]).strip() if row[1] is not None else None
                venditore = str(row[2]).strip() if row[2] is not None else None
                if venditore and 'BERTOLACCI' in venditore.upper():
                    venditore = 'BM'
                date_val = row[3]
                time_str = str(row[4]).strip() if row[4] is not None else ""
                luogo = str(row[5]).strip() if row[5] is not None and str(row[5]).strip() else None
                note = str(row[6]).strip() if row[6] is not None and str(row[6]).strip() else None

                val = row[7]
                cancellato = False
                if isinstance(val, bool):
                    cancellato = val
                elif isinstance(val, (int, float)):
                    cancellato = (val != 0)
                elif val is not None:
                    s = str(val).strip().lower()
                    cancellato = s in ('true', 'yes', 'si', '-1', '1', '-1.0', '1.0', 'checked')

                tipo = str(row[8]).strip() if row[8] is not None and str(row[8]).strip() else None

                # Combine Date and Time
                data_ora = None
                dt = parse_date_val(date_val)
                if dt:
                    hour, minute = 0, 0
                    if time_str:
                        start_time = time_str.split('-')[0].split('to')[0].split('a')[0].strip()
                        cleaned_time = start_time.replace('.', ':').replace(' ', '')
                        try:
                            if ':' in cleaned_time:
                                t_parts = cleaned_time.split(':')
                                hour = int(t_parts[0])
                                minute = int(t_parts[1]) if len(t_parts) > 1 else 0
                            else:
                                hour = int(cleaned_time)
                        except ValueError:
                            pass
                    try:
                        data_ora = dt.replace(hour=hour, minute=minute, second=0, microsecond=0)
                    except ValueError:
                        data_ora = dt

                date_str_key = data_ora.strftime('%Y%m%d%H%M') if data_ora else "NO_DATE"
                venditore_key = (venditore or "NO_VEND").upper()
                interno = f"{interno_raw}_{date_str_key}_{venditore_key}"

                data.append((interno, cliente, venditore, data_ora, luogo, note, cancellato, tipo))
        except Exception as live_err:
            print(f"[Sync] Live [Database] query unavailable ({live_err}), checking [Appuntamenti]...", flush=True)
            used_live_database = False

        # Fallback: Check if table 'Appuntamenti' exists in Access if [Database] wasn't available
        tables = [t.table_name.lower() for t in cursor.tables(tableType='TABLE')] if not used_live_database else []
        use_appuntamenti = (not used_live_database) and ('appuntamenti' in tables)
        
        if use_appuntamenti:
            print("[Sync] Found new Appuntamenti table. Querying it directly...")
            
            # Run a lightweight query to inspect column names from description safely
            cursor.execute("SELECT TOP 1 * FROM [Appuntamenti]")
            columns = [col[0] for col in cursor.description]
            
            note_col = None
            for col in columns:
                c_lower = col.lower()
                if 'note' in c_lower or 'nota' in c_lower or 'istruzioni' in c_lower or 'instruction' in c_lower:
                    note_col = col
                    break
                    
            cancel_col = None
            for col in columns:
                c_lower = col.lower()
                if 'annull' in c_lower or 'cancell' in c_lower or 'cancel' in c_lower or 'elimina' in c_lower:
                    cancel_col = col
                    break

            tipo_col = None
            for col in columns:
                c_lower = col.lower()
                if c_lower == 'tipo' or 'tipologia' in c_lower or c_lower == 'tipoappuntamento' or c_lower == 'type':
                    tipo_col = col
                    break
            
            date_col = None
            for col in columns:
                c_lower = col.lower()
                if 'appunt' in c_lower or 'data' in c_lower or 'giorno' in c_lower or 'date' in c_lower:
                    date_col = col
                    break
            if not date_col:
                date_col = "AppuntVendita"

            time_col = None
            for col in columns:
                c_lower = col.lower()
                if 'fascia' in c_lower or 'ora' in c_lower or 'time' in c_lower:
                    time_col = col
                    break
            if not time_col:
                time_col = "FasciaOrariaVendita"

            select_cols = ["Indice", "Cliente", "Venditore", f"[{date_col}]", f"[{time_col}]"]
            if note_col:
                select_cols.append(f"[{note_col}]")
            if cancel_col:
                select_cols.append(f"[{cancel_col}]")
            if tipo_col:
                select_cols.append(f"[{tipo_col}]")
                
            query = f"SELECT {', '.join(select_cols)} FROM [Appuntamenti] WHERE Indice IS NOT NULL;"
            cursor.execute(query)
            rows = cursor.fetchall()
            
            for row in rows:
                interno = str(row[0]).strip() if row[0] is not None else None
                cliente = row[1].strip() if row[1] else None
                venditore = row[2].strip() if row[2] else None
                if venditore and 'BERTOLACCI' in venditore.upper():
                    venditore = 'BM'
                date_val = row[3]
                time_str = str(row[4]).strip() if row[4] is not None else ""
                luogo = None
                
                note = None
                cancellato = False
                tipo = None
                
                current_idx = 5
                if note_col:
                    note = str(row[current_idx]).strip() if row[current_idx] is not None else None
                    current_idx += 1
                if cancel_col:
                    val = row[current_idx]
                    if isinstance(val, bool):
                        cancellato = val
                    elif isinstance(val, (int, float)):
                        cancellato = (val != 0)
                    elif val is not None:
                        s = str(val).strip().lower()
                        cancellato = s in ('true', 'yes', 'si', '-1', '1', '-1.0', '1.0', 'checked')
                    current_idx += 1
                if tipo_col:
                    tipo = str(row[current_idx]).strip() if row[current_idx] is not None else None
                
                # Combine Date and Time
                data_ora = None
                dt = parse_date_val(date_val)
                if dt:
                    hour, minute = 0, 0
                    if time_str:
                        start_time = time_str.split('-')[0].split('to')[0].split('a')[0].strip()
                        cleaned_time = start_time.replace('.', ':').replace(' ', '')
                        try:
                            if ':' in cleaned_time:
                                t_parts = cleaned_time.split(':')
                                hour = int(t_parts[0])
                                minute = int(t_parts[1]) if len(t_parts) > 1 else 0
                            else:
                                hour = int(cleaned_time)
                        except ValueError:
                            pass
                    try:
                        data_ora = dt.replace(hour=hour, minute=minute, second=0, microsecond=0)
                    except ValueError:
                        data_ora = dt
                            
                # Form a unique identifier combining Indice, Date, and Time to handle duplicate Indices
                interno_raw = str(row[0]).strip() if row[0] is not None else "NO_INDEX"
                date_str_key = data_ora.strftime('%Y%m%d%H%M') if data_ora else "NO_DATE"
                venditore_key = (venditore or "NO_VEND").upper()
                interno = f"{interno_raw}_{date_str_key}_{venditore_key}"
                
                data.append((interno, cliente, venditore, data_ora, luogo, note, cancellato, tipo))
        elif not used_live_database:
            print("[Sync] Appuntamenti table not found. Using fallback Database1 table...")
            # Try querying with [Sede], [Data fatturazione CE], [Testo3]
            has_sede = False
            try:
                query = """
                    SELECT Interno, Cliente, Venditore, [Data contratto], [indirizzo], [Residente a], [Sede], [Data fatturazione CE], [Testo3]
                    FROM [Database1]
                    WHERE Interno IS NOT NULL;
                """
                cursor.execute(query)
                has_sede = True
            except Exception:
                query = """
                    SELECT Interno, Cliente, Venditore, [Data contratto], [indirizzo], [Residente a], [Data fatturazione CE], [Testo3]
                    FROM [Database1]
                    WHERE Interno IS NOT NULL;
                """
                cursor.execute(query)
                has_sede = False
                
            rows = cursor.fetchall()
            for row in rows:
                interno = str(row[0]).strip() if row[0] is not None else None
                cliente = row[1].strip() if row[1] else None
                venditore = row[2].strip() if row[2] else None
                
                address = row[4].strip() if row[4] else ""
                city = row[5].strip() if row[5] else ""
                
                if has_sede:
                    sede = row[6].strip() if row[6] else ""
                    date_val = row[7] if row[7] is not None else row[3]
                    time_str = str(row[8]).strip() if row[8] is not None else ""
                else:
                    sede = ""
                    date_val = row[6] if row[6] is not None else row[3]
                    time_str = str(row[7]).strip() if row[7] is not None else ""
                    
                parts = [p for p in [sede, address, city] if p]
                luogo = " - ".join(parts) if parts else None
                
                # Combine Date and Time
                data_ora = None
                dt = parse_date_val(date_val)
                if dt:
                    hour, minute = 0, 0
                    if time_str:
                        start_time = time_str.split('-')[0].split('to')[0].split('a')[0].strip()
                        cleaned_time = start_time.replace('.', ':').replace(' ', '')
                        try:
                            if ':' in cleaned_time:
                                t_parts = cleaned_time.split(':')
                                hour = int(t_parts[0])
                                minute = int(t_parts[1]) if len(t_parts) > 1 else 0
                            else:
                                hour = int(cleaned_time)
                        except ValueError:
                            pass
                    try:
                        data_ora = dt.replace(hour=hour, minute=minute, second=0, microsecond=0)
                    except ValueError:
                        data_ora = dt
                
                # Form a unique identifier combining Interno, Date, and Time to handle duplicates
                interno_raw = str(row[0]).strip() if row[0] is not None else "NO_INDEX"
                date_str_key = data_ora.strftime('%Y%m%d%H%M') if data_ora else "NO_DATE"
                venditore_key = (venditore or "NO_VEND").upper()
                interno = f"{interno_raw}_{date_str_key}_{venditore_key}"
                
                data.append((interno, cliente, venditore, data_ora, luogo, None, False, None))
        return data
    except Exception as e:
        print(f"Error connecting or reading Access DB ({os.path.basename(db_path)}): {e}")
        return []
    finally:
        if conn:
            try:
                if cursor:
                    cursor.close()
            except Exception:
                pass
            try:
                conn.close()
            except Exception:
                pass
        # Give the OS a split second to release file handles
        time.sleep(0.5)
        # Clean up the temporary file if created
        if is_temp and os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except Exception as rm_err:
                print(f"Warning: Could not remove temporary file {temp_path}: {rm_err}")

def fetch_database1_data(db_path):
    """Fetches vehicle records directly from Database1 table in MS Access."""
    temp_path = os.path.abspath("temp_db1_sync.accdb")
    conn_path = db_path
    if copy_locked_file(db_path, temp_path):
        conn_path = temp_path

    conn = None
    cursor = None
    try:
        conn_str = f"DRIVER={{Microsoft Access Driver (*.mdb, *.accdb)}};DBQ={conn_path};ReadOnly=1;"
        conn = pyodbc.connect(conn_str, autocommit=True)
        cursor = conn.cursor()
        
        tables = [t.table_name.lower() for t in cursor.tables(tableType='TABLE')]
        if 'database1' not in tables:
            return []

        cursor.execute("SELECT TOP 1 * FROM [Database1]")
        cols = [col[0].lower() for col in cursor.description]
        col_map = {name: i for i, name in enumerate(cols)}

        def get_col(row, names):
            for n in names:
                if n in col_map:
                    return row[col_map[n]]
            return None

        cursor.execute("SELECT * FROM [Database1] WHERE Interno IS NOT NULL;")
        rows = cursor.fetchall()
        
        cars = []
        for row in rows:
            try:
                raw_interno = get_col(row, ["interno", "indice", "id"])
                if not raw_interno:
                    continue
                interno = str(raw_interno).strip()
                cliente = str(get_col(row, ["cliente"]) or "").strip()
                venditore = str(get_col(row, ["venditore"]) or "").strip()
                raw_dt = get_col(row, ["data contratto", "datacontratto", "data"])
                dt_val = parse_date_val(raw_dt)
                modello = str(get_col(row, ["modello", "vettura", "descrizione", "testo3"]) or "").strip()
                indirizzo = str(get_col(row, ["indirizzo"]) or "").strip()
                residente_a = str(get_col(row, ["residente a", "residente", "città"]) or "").strip()
                raw_fatt = get_col(row, ["data fatturazione ce", "datafatturazione"])
                fatt_val = parse_date_val(raw_fatt)
                testo3 = str(get_col(row, ["testo3", "note"]) or "").strip()
                nota1 = str(get_col(row, ["nota1", "nota 1", "nota_1"]) or "").strip()
                indice = str(get_col(row, ["indice"]) or interno).strip()

                cars.append({
                    "interno": interno,
                    "indice": indice,
                    "nota1": nota1,
                    "cliente": cliente,
                    "venditore": venditore,
                    "data_contratto": dt_val.isoformat() if dt_val else None,
                    "modello_vettura": modello,
                    "indirizzo": indirizzo,
                    "residente_a": residente_a,
                    "data_fatturazione": fatt_val.isoformat() if fatt_val else None,
                    "testo3": testo3
                })
            except Exception:
                continue
        return cars
    except Exception as e:
        print(f"[Database1 Fetch Notice] {e}", flush=True)
        return []
    finally:
        if cursor:
            try: cursor.close()
            except Exception: pass
        if conn:
            try: conn.close()
            except Exception: pass
        if os.path.exists(temp_path):
            try: os.remove(temp_path)
            except Exception: pass

def push_database1_cars_to_server(cars):
    """Pushes Database1 vehicles directly to local Node server."""
    if not cars:
        return
    try:
        req_data = json.dumps({"cars": cars}).encode("utf-8")
        local_url = "http://localhost:5000/api/sync/push-database1-cars"
        req_local = urllib.request.Request(
            local_url,
            data=req_data,
            headers={"Content-Type": "application/json", "x-sync-key": "rossomandi_secret_sync_2026"}
        )
        with urllib.request.urlopen(req_local, timeout=10) as resp:
            print(f"[Database1 Local Sync] Successfully pushed {len(cars)} Database1 vehicles to Local Server! (HTTP {resp.status})", flush=True)
    except Exception as err:
        pass

def append_contract_to_databaseclienti(db_path, contract_data):
    """Appends a new contract record to MS Access DatabaseClienti by fetching all vehicle columns from Database1 for car interno."""
    if not contract_data or not os.path.exists(db_path):
        return False
    conn = None
    cursor = None
    try:
        conn_str = f"DRIVER={{Microsoft Access Driver (*.mdb, *.accdb)}};DBQ={db_path};ReadOnly=0;"
        conn = pyodbc.connect(conn_str, autocommit=True)
        cursor = conn.cursor()

        # 1. Calculate next Indice
        passed_indice = contract_data.get('indice')
        if passed_indice:
            next_indice = int(passed_indice)
        else:
            cursor.execute("SELECT MAX(Indice) FROM [DatabaseClienti];")
            row = cursor.fetchone()
            current_max = row[0] if (row and row[0]) else 37981
            next_indice = int(current_max) + 1 if int(current_max) >= 37981 else 37982

        # 2. Extract seller/buyer info
        interno = str(contract_data.get('interno', ''))
        nome = contract_data.get('acquirente_nome', '').strip()
        cognome = contract_data.get('acquirente_cognome', '').strip()
        telefono = contract_data.get('acquirente_telefono', '').strip()
        full_name = f"{cognome} {nome}".strip().upper()

        # 3. Fetch all vehicle row columns from Database1 for car interno
        db1_dict = {}
        try:
            cursor.execute("SELECT * FROM [Database1] WHERE [Interno] = ? OR [Indice] = ?;", (interno, int(interno) if interno.isdigit() else 0))
            db1_row = cursor.fetchone()
            if db1_row:
                db1_cols = [r.column_name for r in cursor.columns(table='Database1')]
                db1_dict = dict(zip(db1_cols, db1_row))
        except Exception as fetch_err:
            print(f"[DatabaseClienti Fetch Warning] {fetch_err}", flush=True)

        # 4. Insert full row into DatabaseClienti (excluding calculated auto column CodClientec)
        insert_sql = """
            INSERT INTO [DatabaseClienti] 
            (Indice, Interno, Cliente, Telefono, [E-mail], [Nato a], [Nato a Prov], [Nato il], [Residente a], [indirizzo], Provincia, cap, [Cod fisc], [Solo Partita iva], Telefono2, [Num Civ], Testo5, Testo6, Testo13)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """
        
        try:
            phone_val = float(telefono) if (telefono and telefono.replace('.', '').replace('+', '').isdigit()) else telefono
        except Exception:
            phone_val = telefono

        cursor.execute(insert_sql, (
            next_indice,
            interno,
            full_name,
            phone_val,
            db1_dict.get('E-mail'),
            db1_dict.get('Nato a'),
            db1_dict.get('Nato a Prov'),
            db1_dict.get('Nato il'),
            db1_dict.get('Residente a'),
            db1_dict.get('indirizzo'),
            db1_dict.get('Provincia'),
            db1_dict.get('cap'),
            db1_dict.get('Cod fisc'),
            db1_dict.get('Solo Partita iva'),
            db1_dict.get('Telefono2'),
            db1_dict.get('Num Civ'),
            db1_dict.get('Testo5'),
            full_name,
            db1_dict.get('Testo13')
        ))
        print(f"[DatabaseClienti Append SUCCESS] Appended full contract row to MS Access DatabaseClienti (Indice #{next_indice}, Cliente: {full_name})!", flush=True)
        return True
    except Exception as e:
        print(f"[DatabaseClienti Append Error] {e}", flush=True)
        return False
    finally:
        if cursor:
            try: cursor.close()
            except Exception: pass
        if conn:
            try: conn.close()
            except Exception: pass

def upsert_to_postgresql(data):
    """Inserts new or updates existing records in PostgreSQL and pushes to Cloud backend."""
    if not data:
        return
        
    # Deduplicate data by intorno (first element of tuple) to avoid postgres ON CONFLICT error
    dedup_dict = {}
    for item in data:
        intorno = item[0]
        if intorno:
            dedup_dict[intorno] = item
    deduplicated_data = list(dedup_dict.values())
    
    # 1. Local PostgreSQL sync (optional, fail-safe)
    pg_conn = None
    try:
        upsert_query = """
            INSERT INTO public.appointments (intorno, cliente, venditore, data_ora, luogo, note, cancellato, tipo)
            VALUES %s
            ON CONFLICT (intorno) 
            DO UPDATE SET 
                cliente = EXCLUDED.cliente,
                venditore = EXCLUDED.venditore,
                data_ora = EXCLUDED.data_ora,
                luogo = EXCLUDED.luogo,
                note = EXCLUDED.note,
                cancellato = EXCLUDED.cancellato,
                tipo = EXCLUDED.tipo,
                last_sync = CURRENT_TIMESTAMP;
        """

        pg_conn = psycopg2.connect(PG_CONN_STR)
        cursor = pg_conn.cursor()
        
        execute_values(cursor, upsert_query, deduplicated_data)
        pg_conn.commit()
        print(f"[OK] Successfully synced {len(deduplicated_data)} unique records to local PostgreSQL.", flush=True)
    except Exception as e:
        print(f"[Local PG Notice] Could not write to local PostgreSQL: {e}", flush=True)
    finally:
        if pg_conn:
            try:
                pg_conn.close()
            except Exception:
                pass

    # 2. Direct Supabase Cloud Database Sync (fast, 100% reliable, prunes rescheduled/deleted upcoming rows)
    sb_conn = None
    try:
        sb_conn = psycopg2.connect(SUPABASE_DB_CONN_STR)
        sb_cur = sb_conn.cursor()

        sb_upsert_query = """
            INSERT INTO public.appointments (intorno, cliente, venditore, data_ora, luogo, note, cancellato, tipo, last_sync)
            VALUES %s
            ON CONFLICT (intorno)
            DO UPDATE SET
                cliente = EXCLUDED.cliente,
                venditore = EXCLUDED.venditore,
                data_ora = EXCLUDED.data_ora,
                luogo = EXCLUDED.luogo,
                note = EXCLUDED.note,
                cancellato = EXCLUDED.cancellato,
                tipo = EXCLUDED.tipo,
                last_sync = CURRENT_TIMESTAMP;
        """
        execute_values(
            sb_cur,
            sb_upsert_query,
            deduplicated_data,
            template="(%s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)",
            page_size=500
        )

        # Prune old appointments (> 2 days ago) AND any rescheduled/deleted appointments no longer in Access
        from datetime import datetime as _dt
        today_start = _dt.now().replace(hour=0, minute=0, second=0, microsecond=0)
        all_active_intorni = [str(item[0]) for item in deduplicated_data if item[0]]
        upcoming_count = sum(1 for item in deduplicated_data if item[3] is not None and item[3] >= today_start)
        if all_active_intorni:
            sb_cur.execute(
                "DELETE FROM public.appointments WHERE intorno NOT IN %s",
                (tuple(all_active_intorni),)
            )

        sb_conn.commit()
        sb_cur.close()
        print(f"[LIVE CLOUD SYNC] Synced {len(deduplicated_data)} live appointments ({upcoming_count} upcoming) directly to Supabase DB!", flush=True)
    except Exception as cloud_err:
        print(f"[LIVE CLOUD SYNC WARNING] Direct Supabase sync error: {cloud_err}", flush=True)
    finally:
        if sb_conn:
            try:
                sb_conn.close()
            except Exception:
                pass

def fetch_stock_usato_data(db_path, skip_copy=False):
    """Connects to Access DB and fetches all rows from StockUsato table safely."""
    temp_path = os.path.abspath("temp_stock_sync.accdb")
    conn_path = db_path
    if not skip_copy and copy_locked_file(db_path, temp_path):
        conn_path = temp_path

    conn = None
    cursor = None
    try:
        rows = []
        col_names = []
        try:
            conn_str = f"DRIVER={{Microsoft Access Driver (*.mdb, *.accdb)}};DBQ={conn_path};ReadOnly=1;"
            conn = pyodbc.connect(conn_str, autocommit=True)
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM StockUsato")
            col_names = [col[0].lower() for col in cursor.description]
            rows = cursor.fetchall()
        except Exception as direct_e:
            print(f"[StockUsato Direct Conn Notice] {direct_e}", flush=True)

        print(f"[StockUsato] Successfully queried StockUsato table! Columns: {col_names}", flush=True)
        print(f"[StockUsato Debug] Total rows read from table: {len(rows)}", flush=True)

        def get_val(row, col_map, key_names):
            for kn in key_names:
                kn_clean = kn.lower()
                for cname, idx in col_map.items():
                    if kn_clean in cname:
                        return row[idx]
            return None

        col_map = {name: i for i, name in enumerate(col_names)}

        data = []
        for row in rows:
            try:
                raw_indice = get_val(row, col_map, ["indice", "id"])
                if raw_indice is None:
                    continue
                indice = int(raw_indice)

                targa = str(get_val(row, col_map, ["targa"]) or "").strip()
                marca = str(get_val(row, col_map, ["marca"]) or "").strip()
                versione = str(get_val(row, col_map, ["versione"]) or "").strip()
                
                raw_date = get_val(row, col_map, ["immatricolazione", "data"])
                dt_val = parse_date_val(raw_date)
                
                raw_km = get_val(row, col_map, ["km", "chilometr"])
                km_val = 0
                if raw_km is not None:
                    try:
                        km_val = int(float(str(raw_km).replace('.', '').replace(',', '.').strip()))
                    except ValueError:
                        km_val = 0
                        
                colore = str(get_val(row, col_map, ["colore"]) or "").strip()
                carburante = str(get_val(row, col_map, ["carburante"]) or "").strip()
                cambio = str(get_val(row, col_map, ["cambio"]) or "").strip()

                def format_access_price(val):
                    if val is None or str(val).strip() == '' or str(val).strip() == 'None':
                        return ''
                    try:
                        from decimal import Decimal
                        if isinstance(val, (int, float, Decimal)):
                            num = float(val)
                        else:
                            raw_str = str(val).replace('€', '').replace(' ', '').replace('.', '').replace(',', '.').strip()
                            num = float(raw_str)
                            
                        if num == 0:
                            return '0,00 €'
                        if num >= 1000000:
                            num = num / 10000.0
                            
                        formatted = f"{num:,.2f}".replace(',', 'X').replace('.', ',').replace('X', '.')
                        return f"{formatted} €"
                    except Exception:
                        return str(val).strip()

                def get_exact_col_val(row, col_map, target_name):
                    target = target_name.lower().strip()
                    if target in col_map:
                        return row[col_map[target]]
                    for cname, idx in col_map.items():
                        if target in cname:
                            return row[idx]
                    return None

                p_stimato = format_access_price(get_exact_col_val(row, col_map, "prezzo stimato"))
                p_aut = format_access_price(get_exact_col_val(row, col_map, "prezzo autoscout"))
                p_vendita = format_access_price(get_exact_col_val(row, col_map, "prezzo di vendita") or get_exact_col_val(row, col_map, "prezzo di v"))
                
                raw_pronta = get_val(row, col_map, ["pronta"])
                pronta = bool(raw_pronta) if raw_pronta is not None else False

                data.append({
                    "indice": indice,
                    "targa": targa,
                    "marca": marca,
                    "versione": versione,
                    "data_immatricolazione": dt_val.isoformat() if dt_val else None,
                    "km": km_val,
                    "colore": colore,
                    "carburante": carburante,
                    "cambio": cambio,
                    "prezzo_stimato": p_stimato,
                    "prezzo_aut": p_aut,
                    "prezzo_vendita": p_vendita,
                    "pronta": pronta
                })
            except Exception as row_e:
                print(f"[StockUsato Row Error] {row_e}", flush=True)
                continue

        print(f"[StockUsato Debug] Successfully parsed {len(data)} vehicle items!", flush=True)
        return data
    except Exception as e:
        print(f"[StockUsato] Fetch error: {e}", flush=True)
        return []
    finally:
        if cursor:
            try: cursor.close()
            except Exception: pass
        if conn:
            try: conn.close()
            except Exception: pass

def push_stock_usato_to_render(items):
    """Pushes stock_usato items directly to live Render cloud server and local Node backend."""
    if not items:
        return
    req_data = json.dumps({"items": items}).encode("utf-8")
    
    # 1. Push to local Node server
    try:
        local_url = "http://localhost:5000/api/sync/push-stock-usato"
        req_local = urllib.request.Request(
            local_url,
            data=req_data,
            headers={"Content-Type": "application/json", "User-Agent": "RossomandiSyncService/1.0"}
        )
        with urllib.request.urlopen(req_local, timeout=10) as resp:
            print(f"[StockUsato Local Node Sync] Successfully pushed {len(items)} vehicles to Local Server! (HTTP {resp.status})", flush=True)
    except Exception as err:
        pass

    # 2. Push to Cloud server
    try:
        render_url = "https://rossomandi-auto-srl.vercel.app/api/sync/push-stock-usato"
        req_render = urllib.request.Request(
            render_url,
            data=req_data,
            headers={"Content-Type": "application/json", "User-Agent": "RossomandiSyncService/1.0"}
        )
        with urllib.request.urlopen(req_render, timeout=30) as resp:
            print(f"[StockUsato Live Sync] Successfully pushed {len(items)} vehicles to Cloud DB! (HTTP {resp.status})", flush=True)
    except Exception as err:
        try:
            fb_url = "https://rossomandi-backend.vercel.app/api/sync/push-stock-usato"
            fb_req = urllib.request.Request(
                fb_url,
                data=req_data,
                headers={"Content-Type": "application/json", "User-Agent": "RossomandiSyncService/1.0"}
            )
            with urllib.request.urlopen(fb_req, timeout=30) as resp:
                print(f"[StockUsato Live Sync] Successfully pushed {len(items)} vehicles to Cloud DB via fallback! (HTTP {resp.status})", flush=True)
        except Exception:
            pass

def upsert_stock_usato_to_local_postgresql(items):
    """Inserts or updates stock_usato items in local PostgreSQL."""
    if not items:
        return
    pg_conn = None
    try:
        pg_conn = psycopg2.connect(
            host=PG_HOST,
            port=PG_PORT,
            dbname=PG_DATABASE,
            user=PG_USER,
            password=PG_PASSWORD
        )
        cursor = pg_conn.cursor()
        
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS public.stock_usato (
                indice INT PRIMARY KEY,
                targa VARCHAR(50),
                marca VARCHAR(100),
                versione VARCHAR(255),
                data_immatricolazione TIMESTAMP WITH TIME ZONE,
                km INT,
                colore VARCHAR(100),
                carburante VARCHAR(100),
                cambio VARCHAR(100),
                prezzo_stimato TEXT,
                prezzo_aut TEXT,
                prezzo_vendita TEXT,
                pronta BOOLEAN DEFAULT FALSE,
                updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
            ALTER TABLE public.stock_usato ALTER COLUMN prezzo_stimato TYPE TEXT USING prezzo_stimato::TEXT;
            ALTER TABLE public.stock_usato ALTER COLUMN prezzo_aut TYPE TEXT USING prezzo_aut::TEXT;
            ALTER TABLE public.stock_usato ALTER COLUMN prezzo_vendita TYPE TEXT USING prezzo_vendita::TEXT;
        """)

        for item in items:
            cursor.execute("""
                INSERT INTO public.stock_usato (indice, targa, marca, versione, data_immatricolazione, km, colore, carburante, cambio, prezzo_stimato, prezzo_aut, prezzo_vendita, pronta, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
                ON CONFLICT (indice)
                DO UPDATE SET
                    targa = EXCLUDED.targa,
                    marca = EXCLUDED.marca,
                    versione = EXCLUDED.versione,
                    data_immatricolazione = EXCLUDED.data_immatricolazione,
                    km = EXCLUDED.km,
                    colore = EXCLUDED.colore,
                    carburante = EXCLUDED.carburante,
                    cambio = EXCLUDED.cambio,
                    prezzo_stimato = EXCLUDED.prezzo_stimato,
                    prezzo_aut = EXCLUDED.prezzo_aut,
                    prezzo_vendita = EXCLUDED.prezzo_vendita,
                    pronta = EXCLUDED.pronta,
                    updated_at = CURRENT_TIMESTAMP
            """, (
                item["indice"], item["targa"], item["marca"], item["versione"],
                item["data_immatricolazione"], item["km"], item["colore"],
                item["carburante"], item["cambio"], item["prezzo_stimato"],
                item["prezzo_aut"], item["prezzo_vendita"], item["pronta"]
            ))

        # Prune vehicles removed or sold from Access
        active_indices = [int(item["indice"]) for item in items if item.get("indice") is not None]
        if active_indices:
            cursor.execute("DELETE FROM public.stock_usato WHERE indice NOT IN %s", (tuple(active_indices),))

        pg_conn.commit()
        print(f"[StockUsato Local Sync] Successfully synced {len(items)} vehicles to local PostgreSQL!", flush=True)
    except Exception as e:
        print(f"[StockUsato Local Sync Error] {e}", flush=True)
        if pg_conn:
            pg_conn.rollback()
    finally:
        if pg_conn:
            pg_conn.close()

def _fetch_tab_preventivi_esterni_worker(read_path):
    """Runs inside an isolated short-lived subprocess so Access COM can NEVER hang the main sync daemon."""
    app = None
    db = None
    rs = None
    com_inited = False
    try:
        import win32com.client
        import pythoncom
        pythoncom.CoInitialize()
        com_inited = True

        app = win32com.client.DispatchEx('Access.Application')
        try:
            app.Visible = False
        except Exception:
            pass
        app.OpenCurrentDatabase(read_path, False)
        db = app.CurrentDb()
        rs = db.OpenRecordset('tabPreventiviEsterni')

        cars = []
        seen_indices = set()
        while not rs.EOF:
            data = rs.GetRows(500)
            if not data or not data[0]:
                break
            num_rows = len(data[0])
            for i in range(num_rows):
                indice = str(data[0][i]).strip() if data[0][i] is not None else None
                if not indice or indice in seen_indices:
                    continue
                seen_indices.add(indice)
                marca = str(data[1][i]).strip() if data[1][i] is not None else None
                modello = str(data[2][i]).strip() if data[2][i] is not None else None
                colore_vn = str(data[3][i]).strip() if data[3][i] is not None else None
                rimborso = round(float(data[4][i]), 2) if data[4][i] is not None else None
                tipo = str(data[5][i]).strip() if data[5][i] is not None else None
                rata_f_zero = round(float(data[6][i]), 2) if data[6][i] is not None else None
                nota1 = str(data[7][i]).strip() if data[7][i] is not None else None

                clean_marca = marca.upper().rstrip('1') if marca else None
                cars.append({
                    "indice": indice,
                    "marca": clean_marca,
                    "modello": modello,
                    "colore_vn": colore_vn,
                    "tipo_appunt_vendita": tipo,
                    "rimborso": rimborso,
                    "rata_f_zero": rata_f_zero,
                    "nota1": nota1
                })
        return cars
    finally:
        if rs is not None:
            try: rs.Close()
            except Exception: pass
        if db is not None:
            try: db.Close()
            except Exception: pass
        if app is not None:
            try: app.CloseCurrentDatabase()
            except Exception: pass
            try: app.Quit()
            except Exception: pass
        rs = None
        db = None
        app = None
        if com_inited:
            try:
                import pythoncom
                pythoncom.CoUninitialize()
            except Exception:
                pass

def fetch_tab_preventivi_esterni(db_path):
    """Fetches exact tabPreventiviEsterni query via a timeout-guarded isolated subprocess (45s hard limit)
    so Access COM can NEVER freeze or deadlock the 24/7 sync service.
    """
    if not db_path or not os.path.exists(db_path):
        return []

    temp_path = os.path.abspath(f"temp_preventivi_com_{os.getpid()}.accdb")
    temp_laccdb = temp_path.replace(".accdb", ".laccdb")
    out_json = os.path.abspath(f"temp_preventivi_out_{os.getpid()}.json")
    copied = False
    try:
        if copy_locked_file(db_path, temp_path):
            copied = True
        else:
            print("[MASTER] Could not copy DB for Portale COM sync; skipping cycle.", flush=True)
            return []

        cmd = [sys.executable, os.path.abspath(__file__), "--fetch-portale-worker", temp_path, out_json]
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        try:
            stdout, stderr = proc.communicate(timeout=45)
        except subprocess.TimeoutExpired:
            print("[MASTER] Access COM worker timed out after 45s — killing hung worker so sync NEVER freezes!", flush=True)
            try:
                proc.kill()
                proc.communicate(timeout=5)
            except Exception:
                pass
            return []

        if proc.returncode == 0 and os.path.exists(out_json):
            with open(out_json, "r", encoding="utf-8") as fh:
                return json.load(fh)
        else:
            err_msg = (stderr or stdout or "").strip()[:300]
            print(f"[MASTER] Portale COM worker failed (code={proc.returncode}): {err_msg}", flush=True)
            return []
    except Exception as com_err:
        print(f"[MASTER] Errore lettura tabPreventiviEsterni (will retry next cycle, no wrong fallback): {com_err}", flush=True)
        return []
    finally:
        for p in (temp_path, temp_laccdb, out_json):
            try:
                if os.path.exists(p):
                    os.remove(p)
            except Exception:
                pass

def _load_blob_token():
    tok = os.environ.get("BLOB_READ_WRITE_TOKEN", "").strip().strip('"').strip("'")
    if tok:
        return tok
    env_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")
    if os.path.exists(env_path):
        try:
            with open(env_path, "r", encoding="utf-8") as fh:
                for line in fh:
                    line = line.strip()
                    if line.startswith("BLOB_READ_WRITE_TOKEN="):
                        return line.split("=", 1)[1].strip().strip('"').strip("'")
        except Exception:
            pass
    return ""

_BLOB_CACHE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".vercel_blob_sync_cache.json")

def _load_blob_cache():
    if os.path.exists(_BLOB_CACHE_FILE):
        try:
            with open(_BLOB_CACHE_FILE, "r", encoding="utf-8") as fh:
                data = json.load(fh)
                if isinstance(data, dict):
                    return data
        except Exception:
            pass
    return {"pdfs": {}, "images": {}}

def _save_blob_cache(cache):
    try:
        with open(_BLOB_CACHE_FILE, "w", encoding="utf-8") as fh:
            json.dump(cache, fh, indent=2)
    except Exception:
        pass

_blob_cache = _load_blob_cache()

def _upload_to_vercel_blob(pathname, data_bytes, content_type):
    """Uploads a file directly to Vercel Blob Storage (Public) and returns its permanent CDN URL."""
    tok = _load_blob_token()
    if not tok:
        print("[Vercel Blob Error] BLOB_READ_WRITE_TOKEN missing in backend/.env!", flush=True)
        return None
    encoded_path = "/".join(urllib.parse.quote(part, safe="") for part in pathname.split("/"))
    upload_url = f"https://blob.vercel-storage.com/{encoded_path}"
    req = urllib.request.Request(
        upload_url,
        data=data_bytes,
        method="PUT",
        headers={
            "Authorization": f"Bearer {tok}",
            "Content-Type": content_type,
            "x-api-version": "7",
            "x-add-random-suffix": "0",
            "x-allow-overwrite": "1",
            "x-cache-control-max-age": "31536000",
        },
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        res_json = json.loads(resp.read().decode("utf-8"))
        return res_json.get("url")

def _upsert_cloud_asset_db(code, asset_type, filename, cloud_url, file_size):
    """Updates cloud_assets directly in Supabase PostgreSQL (and notifies backend cache) so the live URL is instant."""
    sb_conn = None
    try:
        sb_conn = psycopg2.connect(SUPABASE_DB_CONN_STR)
        sb_cur = sb_conn.cursor()
        sb_cur.execute(
            """
            INSERT INTO cloud_assets (code, type, filename, cloud_url, file_size, uploaded_at)
            VALUES (%s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
            ON CONFLICT (code, type) DO UPDATE SET
                filename = EXCLUDED.filename,
                cloud_url = EXCLUDED.cloud_url,
                file_size = EXCLUDED.file_size,
                uploaded_at = CURRENT_TIMESTAMP;
            """,
            (str(code).lower().strip(), asset_type, filename, cloud_url, int(file_size)),
        )
        sb_conn.commit()
        sb_cur.close()
    except Exception as db_err:
        print(f"[Cloud Asset DB Notice] {db_err}", flush=True)
    finally:
        if sb_conn:
            try: sb_conn.close()
            except Exception: pass

def _optimize_car_image_hd(fpath):
    """Converts car photos (especially large 2-3MB PNGs) to crisp HD JPEG (max 1400px, quality=88, subsampling=0).
    Originals on disk are NEVER modified. Returns (bytes, content_type, out_ext).
    """
    try:
        from PIL import Image, ImageOps
        import io
        with Image.open(fpath) as im:
            im = ImageOps.exif_transpose(im)
            if im.mode in ("RGBA", "LA", "P"):
                bg = Image.new("RGB", im.size, (255, 255, 255))
                if im.mode == "P":
                    im = im.convert("RGBA")
                bg.paste(im, mask=im.split()[-1] if im.mode in ("RGBA", "LA") else None)
                im = bg
            elif im.mode != "RGB":
                im = im.convert("RGB")
            max_dim = 1400
            if max(im.size) > max_dim:
                im.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            im.save(buf, format="JPEG", quality=88, optimize=True, progressive=True, subsampling=0)
            return buf.getvalue(), "image/jpeg", ".jpg"
    except Exception as opt_err:
        print(f"[Image Optimize Notice] Fallback raw upload for {os.path.basename(fpath)}: {opt_err}", flush=True)
        with open(fpath, "rb") as img_file:
            raw = img_file.read()
        lower = fpath.lower()
        ct = "image/png" if lower.endswith(".png") else ("image/webp" if lower.endswith(".webp") else "image/jpeg")
        ext = os.path.splitext(lower)[1] or ".jpg"
        return raw, ct, ext

def sync_preventivi_pdfs_to_supabase():
    r"""Scans C:\Users\Public\Preventivi_PDF and uploads new or updated PDFs to Vercel Blob Storage automatically."""
    pdf_dir = r"C:\Users\Public\Preventivi_PDF"
    if not os.path.exists(pdf_dir):
        return
    try:
        pdf_cache = _blob_cache.setdefault("pdfs", {})
        changed = False
        files = os.listdir(pdf_dir)
        for f in files:
            if not f.lower().endswith(".pdf"):
                continue
            fpath = os.path.join(pdf_dir, f)
            try:
                stat = os.stat(fpath)
            except Exception:
                continue
            sig = f"{stat.st_size}_{int(stat.st_mtime)}"
            if pdf_cache.get(f) == sig:
                continue

            code = f.lower().replace(".pdf", "").strip()
            with open(fpath, "rb") as pdf_file:
                file_bytes = pdf_file.read()

            try:
                base_blob_url = _upload_to_vercel_blob(f"preventivi-pdfs/{f}", file_bytes, "application/pdf")
                if base_blob_url:
                    ts = int(time.time() * 1000)
                    cloud_url = f"{base_blob_url}?t={ts}"
                    _upsert_cloud_asset_db(code, "pdf", f, cloud_url, stat.st_size)
                    pdf_cache[f] = sig
                    changed = True
                    print(f"[Vercel Blob PDF Sync] Uploaded {f} ({stat.st_size} bytes) -> {base_blob_url}", flush=True)

                    update_payload = json.dumps({
                        "code": code,
                        "filename": f,
                        "cloud_url": cloud_url,
                        "file_size": stat.st_size
                    }).encode("utf-8")
                    for base_url in [
                        "https://rossomandi-auto-srl.vercel.app/api/portal/update-pdf-asset",
                        "http://localhost:5000/api/portal/update-pdf-asset"
                    ]:
                        try:
                            u_req = urllib.request.Request(
                                base_url,
                                data=update_payload,
                                headers={"Content-Type": "application/json", "x-sync-key": "rossomandi_secret_sync_2026"}
                            )
                            with urllib.request.urlopen(u_req, timeout=8) as u_resp:
                                pass
                        except Exception:
                            pass
            except Exception as up_err:
                print(f"[Vercel Blob PDF Sync Error] {f}: {up_err}", flush=True)
        if changed:
            _save_blob_cache(_blob_cache)
    except Exception as e:
        print(f"[Vercel Blob PDF Loop Error] {e}", flush=True)

def sync_car_images_to_supabase():
    r"""Scans C:\Users\Public\Esterni photo, optimizes to crisp HD JPEG, and uploads to Vercel Blob Storage automatically."""
    img_dirs = [r"C:\Users\Public\Esterni photo", r"C:\Users\Public\Cars_Images"]
    valid_exts = ('.jpg', '.jpeg', '.png', '.webp')
    img_cache = _blob_cache.setdefault("images", {})
    changed = False
    for img_dir in img_dirs:
        if not os.path.exists(img_dir):
            continue
        try:
            files = [fn for fn in os.listdir(img_dir) if any(fn.lower().endswith(ext) for ext in valid_exts)]
            files.sort(key=lambda fn: os.path.getmtime(os.path.join(img_dir, fn)) if os.path.exists(os.path.join(img_dir, fn)) else 0)
            for f in files:
                lower = f.lower()
                fpath = os.path.join(img_dir, f)
                try:
                    stat = os.stat(fpath)
                except Exception:
                    continue
                sig = f"{stat.st_size}_{int(stat.st_mtime)}"
                if img_cache.get(f) == sig:
                    continue

                raw_code = lower[:lower.rfind('.')].strip()
                code = raw_code.split()[0].split('_')[0].split('-')[0].split('(')[0].strip() or raw_code
                try:
                    file_bytes, content_type, out_ext = _optimize_car_image_hd(fpath)
                except Exception:
                    continue

                out_filename = f"{code}{out_ext}"
                try:
                    base_blob_url = _upload_to_vercel_blob(f"car-images/{out_filename}", file_bytes, content_type)
                    if base_blob_url:
                        ts = int(time.time() * 1000)
                        cloud_url = f"{base_blob_url}?t={ts}"
                        _upsert_cloud_asset_db(code, "image", out_filename, cloud_url, len(file_bytes))
                        img_cache[f] = sig
                        changed = True
                        print(f"[Vercel Blob Image Sync] Uploaded {f} -> {out_filename} (Code '{code}', {len(file_bytes)//1024} KB HD, orig {stat.st_size//1024} KB)", flush=True)

                        update_payload = json.dumps({
                            "code": code,
                            "filename": out_filename,
                            "cloud_url": cloud_url,
                            "file_size": len(file_bytes)
                        }).encode("utf-8")
                        for base_url in [
                            "https://rossomandi-auto-srl.vercel.app/api/portal/update-image-asset",
                            "http://localhost:5000/api/portal/update-image-asset"
                        ]:
                            try:
                                u_req = urllib.request.Request(
                                    base_url,
                                    data=update_payload,
                                    headers={"Content-Type": "application/json", "x-sync-key": "rossomandi_secret_sync_2026"}
                                )
                                with urllib.request.urlopen(u_req, timeout=8) as u_resp:
                                    pass
                            except Exception:
                                pass
                except Exception as up_err:
                    print(f"[Vercel Blob Image Sync Error] {f}: {up_err}", flush=True)
        except Exception as e:
            print(f"[Vercel Blob Image Loop Error] {e}", flush=True)
    if changed:
        _save_blob_cache(_blob_cache)

SUPABASE_DB_CONN_STR = "postgresql://postgres.ngvcirlrsgqrzhgawubu:Rossomandi2026!@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=require"

def push_tab_preventivi_esterni_to_server(cars):
    """Pushes tabPreventiviEsterni vehicles directly to Supabase cloud DB and local server."""
    if not cars:
        return

    # 1. Direct Supabase Cloud Database Sync (100% reliable, independent of Vercel status)
    try:
        sb_conn = psycopg2.connect(SUPABASE_DB_CONN_STR)
        sb_cur = sb_conn.cursor()
        
        # Ensure table exists
        sb_cur.execute("""
            CREATE TABLE IF NOT EXISTS portale_preventivi_esterni (
                indice VARCHAR(100) PRIMARY KEY,
                marca VARCHAR(100),
                modello VARCHAR(255),
                colore_vn VARCHAR(100),
                tipo_appunt_vendita VARCHAR(100),
                rimborso NUMERIC(10,2),
                rata_f_zero NUMERIC(10,2),
                nota1 VARCHAR(100),
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        """)

        # Prepare records for batch upsert
        records = []
        for c in cars:
            clean_marca = str(c.get("marca") or "").strip().upper().rstrip("1") if c.get("marca") else None
            records.append((
                str(c["indice"]),
                clean_marca,
                c.get("modello"),
                c.get("colore_vn"),
                c.get("tipo_appunt_vendita"),
                float(c["rimborso"]) if c.get("rimborso") is not None else None,
                float(c["rata_f_zero"]) if c.get("rata_f_zero") is not None else None,
                str(c.get("nota1")).strip() if c.get("nota1") else None
            ))

        upsert_sql = """
            INSERT INTO portale_preventivi_esterni (
                indice, marca, modello, colore_vn, tipo_appunt_vendita, rimborso, rata_f_zero, nota1, updated_at
            ) VALUES %s
            ON CONFLICT (indice) DO UPDATE SET
                marca = EXCLUDED.marca,
                modello = EXCLUDED.modello,
                colore_vn = EXCLUDED.colore_vn,
                tipo_appunt_vendita = EXCLUDED.tipo_appunt_vendita,
                rimborso = EXCLUDED.rimborso,
                rata_f_zero = EXCLUDED.rata_f_zero,
                nota1 = EXCLUDED.nota1,
                updated_at = CURRENT_TIMESTAMP;
        """
        execute_values(sb_cur, upsert_sql, records, template="(%s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)")

        # Remove cars no longer in Access
        active_indices = [str(c["indice"]) for c in cars if c.get("indice")]
        if active_indices:
            sb_cur.execute("DELETE FROM portale_preventivi_esterni WHERE indice NOT IN %s", (tuple(active_indices),))

        sb_conn.commit()
        sb_cur.close()
        sb_conn.close()
        print(f"[tabPreventiviEsterni Direct Cloud Sync] Successfully synced {len(cars)} vehicles directly to Supabase DB!", flush=True)
    except Exception as db_err:
        print(f"[tabPreventiviEsterni Direct Cloud Sync Error] {db_err}", flush=True)

    # 2. Push to local Node server (if running)
    req_data = json.dumps({"cars": cars}).encode("utf-8")
    try:
        local_url = "http://localhost:5000/api/portal/sync-preventivi-esterni"
        req_local = urllib.request.Request(
            local_url,
            data=req_data,
            headers={"Content-Type": "application/json", "x-sync-key": "rossomandi_secret_sync_2026"}
        )
        with urllib.request.urlopen(req_local, timeout=5) as resp:
            pass
    except Exception as err:
        pass

def fetch_segnalatori_data(db_path):
    """Fetches rows from Segnalatori table in Access safely."""
    if not db_path or not os.path.exists(db_path):
        return []
    temp_path = os.path.abspath("temp_segnalatori_sync.accdb")
    conn_path = db_path
    if copy_locked_file(db_path, temp_path):
        conn_path = temp_path
    conn = None
    cursor = None
    try:
        conn_str = f"DRIVER={{Microsoft Access Driver (*.mdb, *.accdb)}};DBQ={conn_path};"
        conn = pyodbc.connect(conn_str, autocommit=True)
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM [Segnalatori]")
        col_names = [col[0].lower().strip() for col in cursor.description]
        rows = cursor.fetchall()

        col_map = {name: idx for idx, name in enumerate(col_names)}
        def gval(row, keys):
            for k in keys:
                if k in col_map:
                    return row[col_map[k]]
            return None

        items = []
        for r in rows:
            codice_val = gval(r, ['codice'])
            if codice_val is None:
                continue
            try:
                codice_int = int(codice_val)
            except Exception:
                continue
            nome = str(gval(r, ['cognome nome', 'nome']) or '').strip()
            if not nome:
                continue
            tipo = str(gval(r, ['tipo']) or '').strip().upper()
            tariffa = gval(r, ['tariffaprovv'])
            attivo = bool(gval(r, ['attivo']))
            dt_att = gval(r, ['dataattivazione'])
            dt_str = dt_att.strftime('%d/%m/%Y') if hasattr(dt_att, 'strftime') else (str(dt_att) if dt_att else None)
            tel = gval(r, ['telefono'])
            tel_str = str(int(tel)) if isinstance(tel, float) and tel.is_integer() else (str(tel).strip() if tel else '')
            raw_email = str(gval(r, ['e-mail', 'email']) or '').strip().lower()
            email = raw_email.split()[0].replace('#', '').replace('mailto:', '').strip() if raw_email else ''
            indirizzo = str(gval(r, ['indirizzo e n°', 'indirizzo']) or '').strip()
            prov = str(gval(r, ['provincia']) or '').strip().upper()
            cap = gval(r, ['cap'])
            cap_str = str(int(cap)) if isinstance(cap, float) and cap.is_integer() else (str(cap).strip() if cap else '')

            items.append({
                "codice": codice_int,
                "cognome_nome": nome,
                "tipo": tipo,
                "tariffa_provv": float(tariffa) if tariffa is not None else 0.0,
                "attivo": attivo,
                "data_attivazione": dt_str,
                "telefono": tel_str,
                "email": email,
                "indirizzo": indirizzo,
                "provincia": prov,
                "cap": cap_str
            })
        return items
    except Exception as e:
        print(f"[Segnalatori Fetch Notice] {e}", flush=True)
        return []
    finally:
        if cursor:
            try: cursor.close()
            except Exception: pass
        if conn:
            try: conn.close()
            except Exception: pass
        if os.path.exists(temp_path):
            try: os.remove(temp_path)
            except Exception: pass

def push_segnalatori_to_server(items):
    """Pushes Segnalatori rows directly to Supabase and to Vercel/local server for email triggers."""
    if not items:
        return
    # 1. Direct instant upsert to Supabase DB (100% reliable, <1 second)
    try:
        sb_conn = psycopg2.connect(SUPABASE_DB_CONN_STR)
        sb_cur = sb_conn.cursor()
        for it in items:
            c_int = int(it["codice"])
            t_str = str(it.get("tipo") or "").strip().upper()
            f_code = f"{c_int}{t_str}"
            sb_cur.execute("""
                INSERT INTO segnalatori_access (
                    codice, full_code, cognome_nome, tipo, tariffa_provv, attivo,
                    data_attivazione, telefono, email, indirizzo, provincia, cap, updated_at
                )
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,CURRENT_TIMESTAMP)
                ON CONFLICT (codice) DO UPDATE SET
                    full_code = EXCLUDED.full_code,
                    cognome_nome = EXCLUDED.cognome_nome,
                    tipo = EXCLUDED.tipo,
                    tariffa_provv = EXCLUDED.tariffa_provv,
                    attivo = EXCLUDED.attivo,
                    data_attivazione = EXCLUDED.data_attivazione,
                    telefono = EXCLUDED.telefono,
                    email = EXCLUDED.email,
                    indirizzo = EXCLUDED.indirizzo,
                    provincia = EXCLUDED.provincia,
                    cap = EXCLUDED.cap,
                    updated_at = CURRENT_TIMESTAMP
            """, (
                c_int, f_code, it.get("cognome_nome"), t_str,
                float(it.get("tariffa_provv") or 0), bool(it.get("attivo")),
                it.get("data_attivazione"), it.get("telefono") or None,
                it.get("email") or None, it.get("indirizzo") or None,
                it.get("provincia") or None, it.get("cap") or None
            ))
        active_c = [int(i["codice"]) for i in items if i.get("codice") is not None]
        if active_c:
            sb_cur.execute("DELETE FROM segnalatori_access WHERE codice NOT IN %s", (tuple(active_c),))
        sb_conn.commit()
        sb_cur.close()
        sb_conn.close()
    except Exception as e:
        print(f"[Segnalatori Direct DB Notice] {e}", flush=True)

    # 2. Call Vercel API to sync login user & trigger welcome email if new/changed email
    req_data = json.dumps({"items": items}).encode("utf-8")
    for url in [
        "https://rossomandi-auto-srl.vercel.app/api/sync/push-segnalatori",
        "http://localhost:5000/api/sync/push-segnalatori"
    ]:
        try:
            req = urllib.request.Request(
                url,
                data=req_data,
                headers={"Content-Type": "application/json", "User-Agent": "RossomandiSyncService/1.0"}
            )
            with urllib.request.urlopen(req, timeout=20) as resp:
                if "vercel" in url:
                    print(f"[Segnalatori Live Sync] Synced {len(items)} segnalatori to Cloud! (HTTP {resp.status})", flush=True)
        except Exception:
            pass

def fetch_tracking_segnalatori_data(db_path):
    """Fetches rows from TrackingSegnalatori query/table in Access safely (isolated)."""
    if not db_path or not os.path.exists(db_path):
        return []
    temp_path = os.path.abspath("temp_tracking_segnalatori.accdb")
    conn_path = db_path
    if copy_locked_file(db_path, temp_path):
        conn_path = temp_path
    conn = None
    cursor = None
    try:
        conn_str = f"DRIVER={{Microsoft Access Driver (*.mdb, *.accdb)}};DBQ={conn_path};"
        conn = pyodbc.connect(conn_str, autocommit=True)
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM [TrackingSegnalatori]")
        col_names = [col[0].lower().strip() for col in cursor.description]
        rows = cursor.fetchall()

        col_map = {name: idx for idx, name in enumerate(col_names)}
        def gval(row, keys):
            for k in keys:
                if k in col_map:
                    return row[col_map[k]]
            return None

        def fmt_dt(v):
            if v is None:
                return None
            if hasattr(v, 'strftime'):
                return v.strftime('%d/%m/%Y')
            s = str(v).strip()
            return s if s else None

        items = []
        for r in rows:
            idx_val = gval(r, ['indice'])
            seg_val = gval(r, ['segnalatore'])
            if idx_val is None or seg_val is None:
                continue
            try:
                idx_int = int(idx_val)
                seg_int = int(seg_val)
            except Exception:
                continue

            items.append({
                "indice": idx_int,
                "segnalatore": seg_int,
                "cliente": str(gval(r, ['cliente']) or '').strip(),
                "preventivo_data": fmt_dt(gval(r, ['preventivodata'])),
                "approvazione_finanziamento": fmt_dt(gval(r, ['approvazionefinanziamento'])),
                "consegne": fmt_dt(gval(r, ['consegne'])),
                "tariffa_provv": float(gval(r, ['tariffaprovv']) or 0.0)
            })
        return items
    except Exception as e:
        print(f"[TrackingSegnalatori Fetch Notice] {e}", flush=True)
        return []
    finally:
        if cursor:
            try: cursor.close()
            except Exception: pass
        if conn:
            try: conn.close()
            except Exception: pass
        if os.path.exists(temp_path):
            try: os.remove(temp_path)
            except Exception: pass

def push_tracking_segnalatori_to_server(items):
    """Pushes TrackingSegnalatori rows directly to Supabase and to Vercel/local server (isolated)."""
    if not items:
        return
    try:
        sb_conn = psycopg2.connect(SUPABASE_DB_CONN_STR)
        sb_cur = sb_conn.cursor()
        for it in items:
            sb_cur.execute("""
                INSERT INTO tracking_segnalatori_access (
                    indice, segnalatore_num, cliente, preventivo_data, approvazione_finanziamento, consegne, tariffa_provv, updated_at
                )
                VALUES (%s,%s,%s,%s,%s,%s,%s,CURRENT_TIMESTAMP)
                ON CONFLICT (indice) DO UPDATE SET
                    segnalatore_num = EXCLUDED.segnalatore_num,
                    cliente = EXCLUDED.cliente,
                    preventivo_data = EXCLUDED.preventivo_data,
                    approvazione_finanziamento = EXCLUDED.approvazione_finanziamento,
                    consegne = EXCLUDED.consegne,
                    tariffa_provv = EXCLUDED.tariffa_provv,
                    updated_at = CURRENT_TIMESTAMP
            """, (
                int(it["indice"]), int(it["segnalatore"]),
                it.get("cliente"), it.get("preventivo_data"),
                it.get("approvazione_finanziamento"), it.get("consegne"),
                float(it.get("tariffa_provv") or 0)
            ))
        active_idx = [int(i["indice"]) for i in items if i.get("indice") is not None]
        if active_idx:
            sb_cur.execute("DELETE FROM tracking_segnalatori_access WHERE indice NOT IN %s", (tuple(active_idx),))

        # Auto-remove temporary yellow QR rows from segnalatori_clienti_history once BDC enters that client in Access TrackingSegnalatori
        try:
            import re as _re
            def _norm_keys(name_str):
                s = _re.sub(r"[^a-z0-9\s]", " ", str(name_str or "").lower()).strip()
                tokens = [t for t in s.split() if t]
                compact = "".join(tokens)
                sorted_words = " ".join(sorted(tokens))
                sorted_compact = "".join(sorted(tokens))
                return compact, sorted_words, sorted_compact

            access_by_seg = {}
            for it in items:
                s_num = int(it["segnalatore"])
                c_name = str(it.get("cliente") or "").strip()
                if not c_name:
                    continue
                compact, s_words, s_compact = _norm_keys(c_name)
                if not compact:
                    continue
                access_by_seg.setdefault(s_num, []).append((compact, s_words, s_compact))

            sb_cur.execute("SELECT id, segnalatore_code, client_name FROM segnalatori_clienti_history")
            qr_rows = sb_cur.fetchall()
            to_delete_ids = []
            for q_id, q_code, q_name in qr_rows:
                m_num = _re.search(r"\d+", str(q_code or ""))
                if not m_num:
                    continue
                q_seg_num = int(m_num.group(0))
                candidates = access_by_seg.get(q_seg_num, [])
                if not candidates:
                    continue
                qc, qw, qsc = _norm_keys(q_name)
                if not qc:
                    continue
                matched = False
                for ac, aw, asc in candidates:
                    if qc == ac or qw == aw or qsc == asc:
                        matched = True
                        break
                    if len(qc) >= 4 and len(ac) >= 4 and (qc in ac or ac in qc):
                        matched = True
                        break
                if matched:
                    to_delete_ids.append(q_id)

            if to_delete_ids:
                sb_cur.execute("DELETE FROM segnalatori_clienti_history WHERE id IN %s", (tuple(to_delete_ids),))
                print(f"[TrackingSegnalatori Auto-Cleanup] Permanently removed {len(to_delete_ids)} matched QR lead(s) now entered in Access!", flush=True)
        except Exception as cleanup_err:
            print(f"[TrackingSegnalatori Cleanup Notice] {cleanup_err}", flush=True)

        sb_conn.commit()
        sb_cur.close()
        sb_conn.close()
        print(f"[TrackingSegnalatori Direct Cloud Sync] Synced {len(items)} tracking records directly to Supabase DB!", flush=True)
    except Exception as e:
        print(f"[TrackingSegnalatori Direct DB Notice] {e}", flush=True)

_initial_sync_file_mtime = os.path.getmtime(os.path.abspath(__file__)) if os.path.exists(os.path.abspath(__file__)) else 0

def _check_auto_reload():
    try:
        current_mtime = os.path.getmtime(os.path.abspath(__file__))
        if _initial_sync_file_mtime and current_mtime != _initial_sync_file_mtime:
            print("[Auto-Reload] sync.py updated on disk! Exiting so service restarts with new code...", flush=True)
            os._exit(0)
    except Exception:
        pass

def _get_live_db_path():
    user_home = os.path.expanduser("~")
    candidate_paths = [
        r"\\192.168.12.250\Agenda_Vendita\Gestione VN2_be.accdb",
        r"\\192.168.12.250\Agenda Vendita\Gestione VN2_be.accdb",
        r"Z:\Gestione VN2_be.accdb",
        r"Z:\Agenda Vendita\Gestione VN2_be.accdb",
        r"C:\Users\Public\Documents\Agenda Vendita\Gestione VN2_be.accdb",
        r"C:\Users\Public\Public Documents\Agenda Vendita\Gestione VN2_be.accdb",
        os.path.join(user_home, "Documents", "Agenda Vendita", "Gestione VN2_be.accdb"),
    ]
    for path in candidate_paths:
        if os.path.exists(path):
            return path
    return None

def fast_appointments_sync_loop():
    """Dedicated high-priority ODBC thread exclusively for Appointments ([Database]) and StockUsato.
    Completely isolated from Access COM (Portale) and Database1 so appointments NEVER stall or lag!
    """
    last_db_sig = None
    last_full_sync = 0
    snap_path = os.path.abspath("temp_fast_appt_stock.accdb")
    while True:
        try:
            _check_auto_reload()
            path = _get_live_db_path()
            if path:
                try:
                    st = os.stat(path)
                    sig = (st.st_size, int(st.st_mtime))
                except Exception:
                    sig = None
                now = time.time()
                # Sync immediately whenever Access DB changes on disk, OR at least every 30s
                if sig != last_db_sig or (now - last_full_sync) >= 30:
                    if copy_locked_file(path, snap_path):
                        try:
                            appt_data = fetch_access_data(snap_path, skip_copy=True)
                            if appt_data:
                                print(f"[Sync] Read {len(appt_data)} records from Access DB. Syncing to PostgreSQL...", flush=True)
                                upsert_to_postgresql(appt_data)
                            stock_data = fetch_stock_usato_data(snap_path, skip_copy=True)
                            if stock_data:
                                print(f"[StockUsato] Read {len(stock_data)} vehicles from Access DB. Syncing...", flush=True)
                                upsert_stock_usato_to_local_postgresql(stock_data)
                                push_stock_usato_to_render(stock_data)
                            last_db_sig = sig
                            last_full_sync = time.time()
                        finally:
                            try:
                                if os.path.exists(snap_path):
                                    os.remove(snap_path)
                            except Exception:
                                pass
        except Exception as e:
            print(f"[Fast Appointments Loop Error] {e}", flush=True)
        time.sleep(5)

def fast_segnalatori_sync_loop():
    """Dedicated fast 5-second thread exclusively for Segnalatori and TrackingSegnalatori so it is NEVER delayed by other tables!"""
    while True:
        try:
            _check_auto_reload()
            path = _get_live_db_path()
            if path:
                seg_items = fetch_segnalatori_data(path)
                if seg_items:
                    push_segnalatori_to_server(seg_items)
                trk_items = fetch_tracking_segnalatori_data(path)
                if trk_items:
                    push_tracking_segnalatori_to_server(trk_items)
        except Exception as e:
            print(f"[Fast Segnalatori Loop Error] {e}", flush=True)
        time.sleep(5)

def background_asset_sync_loop():
    """Runs PDF and car image uploads continuously in a separate thread so the main car-data sync loop is NEVER blocked."""
    while True:
        try:
            sync_preventivi_pdfs_to_supabase()
            sync_car_images_to_supabase()
        except Exception as e:
            print(f"[Asset Sync Error] {e}", flush=True)
        time.sleep(10)

def main():
    print("MS Access Backend Sync Service started (isolated threads: Appointments/Stock 5s, Segnalatori 5s, Portale COM 45s-timeout).", flush=True)
    last_portale_sig = None
    last_portale_sync = 0

    while True:
        try:
            _check_auto_reload()
            path = _get_live_db_path()
            if path:
                try:
                    st = os.stat(path)
                    sig = (st.st_size, int(st.st_mtime))
                except Exception:
                    sig = None
                now = time.time()
                # Sync Portale (COM subprocess) & Database1 when DB changes or every 60s
                if sig != last_portale_sig or (now - last_portale_sync) >= 60:
                    try:
                        portale_data = fetch_tab_preventivi_esterni(path)
                        if portale_data:
                            print(f"[tabPreventiviEsterni] Read {len(portale_data)} vehicles for Portale. Syncing...", flush=True)
                            push_tab_preventivi_esterni_to_server(portale_data)
                    except Exception as pe:
                        print(f"[tabPreventiviEsterni Safe Notice] {pe}", flush=True)

                    try:
                        db1_data = fetch_database1_data(path)
                        if db1_data:
                            print(f"[Database1] Read {len(db1_data)} vehicles from Access DB. Syncing...", flush=True)
                            push_database1_cars_to_server(db1_data)
                    except Exception as de:
                        print(f"[Database1 Safe Notice] {de}", flush=True)

                    last_portale_sig = sig
                    last_portale_sync = time.time()
        except Exception as e:
            print(f"Sync loop error: {e}", flush=True)

        _check_auto_reload()
        time.sleep(10)

if __name__ == "__main__":
    if len(sys.argv) >= 4 and sys.argv[1] == "--fetch-portale-worker":
        _cars = _fetch_tab_preventivi_esterni_worker(sys.argv[2])
        with open(sys.argv[3], "w", encoding="utf-8") as _fh:
            json.dump(_cars, _fh)
        sys.exit(0)
    threading.Thread(target=background_asset_sync_loop, daemon=True).start()
    threading.Thread(target=fast_appointments_sync_loop, daemon=True).start()
    threading.Thread(target=fast_segnalatori_sync_loop, daemon=True).start()
    main()
