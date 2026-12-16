"""Проверка загрузки на утилитах из официальной файловой системы OpenWrt x86_64."""
import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

source = Path(sys.argv[1]).read_text()
with tempfile.TemporaryDirectory() as d:
    root = Path(d)
    public = root / "public"
    public.mkdir()
    target = public / "custom-wallpaper.jpg"
    target.write_bytes(b"old")
    helper = root / "rpc.sh"
    helper.write_text(source.replace("/www/luci-static/dementre", str(public))
                      .replace("/var/lock/dementre-wallpaper.lock", str(root / "lock"))
                      .replace("/tmp/dementre-wallpaper-upload", str(root / "pending"))
                      .replace("/tmp/dementre-wallpaper.XXXXXX", str(root / "work.XXXXXX")))
    firmware = Path(sys.argv[2]).resolve()
    tools = root / "bin"
    tools.mkdir()
    # Запускаем только программы проверяемой прошивки, без подстановок из PATH хоста.
    for name in "sh flock rm mkdir tr grep cat head tail wc mktemp chmod sha256sum cut mv hexdump jsonfilter ucode".split():
        program = next(firmware / part / name for part in ("bin","usr/bin","sbin","usr/sbin")
                       if (firmware / part / name).is_file())
        args = f"{program}" if name in ("jsonfilter", "ucode") else f"{firmware}/bin/busybox {name}"
        if name == "ucode":
            args += f" -L '{firmware}/usr/lib/ucode/*.so'"
        wrapper = tools / name
        wrapper.write_text(f'#!/bin/sh\nexec {firmware}/lib/ld-musl-x86_64.so.1 --library-path {firmware}/lib:{firmware}/usr/lib {args} "$@"\n')
        wrapper.chmod(0o755)
    env = {"PATH": str(tools)}
    def call(method, **params):
        payload=json.dumps(params).encode()
        assert len(payload)<40000
        output=subprocess.check_output(["sh",str(helper),"call",method],input=payload,env=env)
        return json.loads(output)
    def start():
        r=call("begin")
        assert r["status"]=="ready"
        return r["token"]
    def append(token, index, image):
        return call("append",token=token,index=index,image=image)["status"]
    # A transport fixture with JPEG start/end markers, not an image decoder test.
    raw=b"\xff\xd8\xff"+bytes(range(256))*800+b"\xff\xd9"
    encoded=base64.b64encode(raw).decode()
    token=start()
    assert append(token,1,"AAAA")=="invalid"
    assert append(token,0,"!!!!")=="invalid"
    assert target.read_bytes()==b"old"
    for index,offset in enumerate(range(0,len(encoded),32768)):
        assert append(token,index,encoded[offset:offset+32768])=="appended"
    assert target.read_bytes()==b"old"
    assert call("replace",token=token,color="invalid")["status"]=="invalid"
    assert target.read_bytes()==b"old"
    result=call("replace",token=token,color="#123abc")
    assert result["status"]=="saved"
    digest=hashlib.sha256(raw).hexdigest()
    assert result["revision"]==digest
    assert target.read_bytes()==b"\xff\xd8\xff\xfe\x00\x49"+b"#123abc"+digest.encode()+raw[2:]
    assert not (root/"pending").exists()
    previous=target.read_bytes()
    token=start()
    assert append(token,0,"AAAA")=="appended"
    assert call("replace",token=token,color="#123abc")["status"]=="invalid"
    assert target.read_bytes()==previous
    assert call("abort",token=token)["status"]=="aborted"
    a=start(); b=start()
    assert append(a,0,"AAAA")=="expired"
    assert call("abort",token=b)["status"]=="aborted"
    assert call("remove")["status"]=="removed"
    assert not target.exists()
    print("Проверка передачи фона пройдена")
