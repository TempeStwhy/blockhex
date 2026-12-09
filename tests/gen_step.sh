#!/bin/bash
R=/opt/magix-rootfs
SP=/spack/opt/spack/linux-ubuntu24.04-x86_64/gcc-13.3.0
for f in gen_step gen_step2; do
  cp /mnt/d/_mk/blockhex/tests/$f.py $R/root/
  chroot $R env PYTHONPATH=$SP/magix3d-2.7.0-iafl5epiq5vsra3os4sumsirr45f3ve2/lib/python3.11/site-packages \
    $SP/python-venv-1.0-wtivwqzo6sr253ycs5ncgrunlhpmr43o/bin/python3 /root/$f.py > /tmp/bh_$f.log 2>&1
  echo "$f exit=$?"; grep -a -E 'MAGIX|TEE|Traceback|Error|failed' /tmp/bh_$f.log | cut -c1-300
done
ls -la $R/root/bh_* ; cp $R/root/bh_*.step /mnt/d/_mk/blockhex/models/ 2>/dev/null
cp $R/root/pipetee.stp /mnt/d/_mk/blockhex/models/ 2>/dev/null; ls -la /mnt/d/_mk/blockhex/models
