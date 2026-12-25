// Fictional fixture only. Never opens the existing local or production database.
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import Database from 'better-sqlite3';
const tmp=await mkdtemp(join(tmpdir(),'learning-backup-fixture-'));
const source=join(tmp,'fictional.sqlite'),snapshot=join(tmp,'snapshot.sqlite');
try{
 const db=new Database(source);db.pragma('journal_mode = WAL');
 db.exec(await readFile(new URL('../../src/parent/schema.sql',import.meta.url),'utf8'));
 db.exec('CREATE TABLE fixture_marker (id INTEGER PRIMARY KEY, sample TEXT NOT NULL)');
 db.prepare('INSERT INTO fixture_marker VALUES (?,?)').run(1,'fictional before backup');
 await db.backup(snapshot);
 db.prepare('UPDATE fixture_marker SET sample=?').run('fictional after backup');db.close();
 const restored=new Database(snapshot,{readonly:true,fileMustExist:true});
 try{assert.equal(restored.pragma('integrity_check',{simple:true}),'ok');assert.deepEqual(restored.pragma('foreign_key_check'),[]);assert.equal(restored.prepare('SELECT sample FROM fixture_marker WHERE id=1').pluck().get(),'fictional before backup');}
 finally{restored.close();}
 console.log('PASS: online WAL snapshot of fictional schema; restored pre-change row; integrity and foreign-key checks. No production data or remote backup tested.');
}finally{await rm(tmp,{recursive:true,force:true});}
