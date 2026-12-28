// Local experimental authority; not a Cloudflare deployment or production DB migration.
import {DatabaseSync} from 'node:sqlite';
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s),role=r=>r==='preview'||r==='gift',number=n=>Number.isSafeInteger(n)&&n>=0;
export class SqliteGrants {
 #db;
 constructor(path){this.#db=new DatabaseSync(path);this.#db.exec(`PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY,role TEXT NOT NULL CHECK(role IN ('preview','gift')),epoch INTEGER NOT NULL CHECK(epoch>0),active INTEGER NOT NULL CHECK(active IN (0,1))) STRICT;
 CREATE TABLE IF NOT EXISTS grants(key TEXT PRIMARY KEY,session_key TEXT NOT NULL REFERENCES sessions(key),session_epoch INTEGER NOT NULL,expires_at INTEGER NOT NULL,revoked INTEGER NOT NULL DEFAULT 0 CHECK(revoked IN (0,1))) STRICT;
 CREATE INDEX IF NOT EXISTS session_grants ON grants(session_key,session_epoch,revoked,expires_at);`);}
 createSession(key,who){if(!hex(key)||!role(who))return false;return this.#db.prepare('INSERT OR IGNORE INTO sessions VALUES(?,?,1,1)').run(key,who).changes===1;}
 register({key,identity,expiresAt,now}){
  if(!hex(key)||!hex(identity?.key)||!role(identity?.role)||!number(identity?.epoch)||identity.epoch<1||!number(now)||!number(expiresAt)||expiresAt<=now||expiresAt>now+90*86400e3)return false;
  // One atomic SQLite write, including same trusted epoch/role and a bounded active grant count.
  return this.#db.prepare(`INSERT OR IGNORE INTO grants(key,session_key,session_epoch,expires_at)
  SELECT ?,s.key,s.epoch,? FROM sessions s WHERE s.key=? AND s.role=? AND s.epoch=? AND s.active=1
  AND (SELECT COUNT(*) FROM grants g WHERE g.session_key=s.key AND g.session_epoch=s.epoch AND g.revoked=0 AND g.expires_at>?)<8`).run(key,expiresAt,identity.key,identity.role,identity.epoch,now).changes===1;
 }
 active(key,now){if(!hex(key)||!number(now))return false;return !!this.#db.prepare(`SELECT 1 FROM grants g JOIN sessions s ON s.key=g.session_key WHERE g.key=? AND g.revoked=0 AND g.expires_at>? AND s.active=1 AND s.epoch=g.session_epoch`).get(key,now);}
 revokeToken(key,now){if(!hex(key)||!number(now))return false;return this.#db.prepare(`UPDATE grants SET revoked=1 WHERE key=? AND revoked=0 AND expires_at>? AND EXISTS(SELECT 1 FROM sessions s WHERE s.key=grants.session_key AND s.active=1 AND s.epoch=grants.session_epoch)`).run(key,now).changes===1;}
 // Trusted backend operation, not remotely exposed. Session ID may never be reused.
 revokeSession(key,epoch){if(!hex(key)||!number(epoch)||epoch<1||epoch>=Number.MAX_SAFE_INTEGER)return false;return this.#db.prepare('UPDATE sessions SET active=0,epoch=epoch+1 WHERE key=? AND epoch=? AND active=1').run(key,epoch).changes===1;}
 close(){this.#db.close();}
}
