#!/bin/bash
R=/opt/magix-rootfs
SP=/spack/opt/spack/linux-ubuntu24.04-x86_64/gcc-13.3.0
W=${1:-/mnt/d/_mk/blockhex}
cp $W/tests/gen_step4.py $R/root/
chroot $R env PYTHONPATH=$SP/magix3d-2.7.0-iafl5epiq5vsra3os4sumsirr45f3ve2/lib/python3.11/site-packages \
  $SP/python-venv-1.0-wtivwqzo6sr253ycs5ncgrunlhpmr43o/bin/python3 /root/gen_step4.py > /tmp/bh_gen4.log 2>&1
echo "exit=$?"; grep -a -E 'MAGIX|Traceback|Error' /tmp/bh_gen4.log | cut -c1-300
cp $R/root/bh_cone.step $W/models/ && echo copied bh_cone
