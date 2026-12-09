#!/bin/bash
R=/opt/magix-rootfs
SP=/spack/opt/spack/linux-ubuntu24.04-x86_64/gcc-13.3.0
cp /mnt/d/_mk/blockhex/tests/gen_step3.py $R/root/
chroot $R env PYTHONPATH=$SP/magix3d-2.7.0-iafl5epiq5vsra3os4sumsirr45f3ve2/lib/python3.11/site-packages \
  $SP/python-venv-1.0-wtivwqzo6sr253ycs5ncgrunlhpmr43o/bin/python3 /root/gen_step3.py > /tmp/bh_gen3.log 2>&1
echo "exit=$?"; grep -a -E 'MAGIX|Traceback|Error' /tmp/bh_gen3.log | cut -c1-300
for f in bh_box bh_cyl bh_sphere; do cp $R/root/$f.step /mnt/d/_mk/blockhex/models/ && echo copied $f; done
