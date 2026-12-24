# mesh.sh name data-json
cd /tmp/meshy; export NODE_USE_ENV_PROXY=1; S=/mnt/project-files/opening/town/sheets
[ -s m-$1.glb ] && exit
timeout 560 npm exec --yes --package=meshy-cli@0.4.0 -- meshy image-to-3d create --image-url $S/$1.png --should-texture true --enable-pbr true --remove-lighting true --texture-resolution 4k --data "$2" > m-$1.json 2>m-$1.err
u=$(python3 -c "
import re;s=open('m-$1.json').read();r=re.findall(r'https://[^\"]*\.glb\?[^\"]*',s);print(r[0] if r else '')")
[ -n "$u" ] && curl -s "$u" -o m-$1.glb && ls -la m-$1.glb || { echo "$1 FAILED"; tail -c 400 m-$1.err; head -c 600 m-$1.json; }
