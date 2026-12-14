# 15강 2회차: 해설 343번 y''+y=tan x 검산 (방법1 대입, 방법2 매개변수 공식을 sympy로 적분)
from sympy import symbols, cos, sin, tan, sec, log, diff, simplify, integrate, Abs
x = symbols('x')
L = lambda y: simplify(diff(y, x, 2) + y - tan(x))
ans = -cos(x)*log(sec(x) + tan(x))
print("answer:", L(ans))
for nm, y in [("+cos ln(sec+tan)", cos(x)*log(sec(x) + tan(x))), ("-sin ln(sec+tan)", -sin(x)*log(sec(x) + tan(x))),
              ("-cos ln cos", -cos(x)*log(cos(x)))]:
    print("  wrong", nm, ":", L(y) != 0)
y1, y2, r = cos(x), sin(x), tan(x)
W = simplify(y1*diff(y2, x) - diff(y1, x)*y2)
yp = -y1*integrate(simplify(y2*r/W), x) + y2*integrate(simplify(y1*r/W), x)
print("W =", W, "| formula yp:", simplify(yp), "| residual:", L(yp))
print("difference from answer is homogeneous:", simplify(diff(yp - ans, x, 2) + (yp - ans)))
